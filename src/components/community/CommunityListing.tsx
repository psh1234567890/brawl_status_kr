"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { useEarlyInput } from "../../hooks/useEarlyInput";
import { getCommunityEngagementMessages } from "../../i18n/communityEngagementMessages";
import { getCommunityImageMessages } from "../../i18n/communityImageMessages";
import { getCommunityListingMessages, guestLabels } from "../../i18n/communityListingMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { formatItems } from "../../i18n/formatters";
import { getMessages } from "../../i18n/messages";
import { isCommunityId, type CommunityEntry, type CommunityImage } from "../../utils/community";
import AppLink from "../AppLink";
import { categories, type Category } from "../../utils/communityFilters";
import styles from "./CommunityListing.module.css";

export type CommunityListingFilters = {
  category: "all" | "popular" | Category;
  sort: "latest" | "recommended" | "byComments";
  field: "title" | "body" | "author";
  query: string;
  mine: boolean;
  bookmarks?: boolean;
  page: number;
};

export type CommunityListingPost = Pick<CommunityEntry, "authorType" | "id" | "title" | "alias" | "createdAt" | "commentCount" | "status" | "images">
  & { category: Category; pinned: boolean; recommendationCount?: number };

type Props = {
  locale: Locale;
  filters: CommunityListingFilters;
  posts: readonly CommunityListingPost[];
  status: "loading" | "ready" | "error";
  hasMore: boolean;
  canShowMine: boolean;
  rankingEnabled?: boolean;
  showBookmarks?: boolean;
  onChange: (filters: CommunityListingFilters) => void;
  onRetry: () => void;
};

export default function CommunityListing({
  locale, filters, posts, status, hasMore, canShowMine, rankingEnabled = false, showBookmarks = false, onChange, onRetry,
}: Props) {
  const copy = getCommunityMessages(locale);
  const labels = getCommunityListingMessages(locale);
  const engagement = getCommunityEngagementMessages(locale);
  const [preview, setPreview] = useState<CommunityImage | null>(null);
  const photoDialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  // Revoke the image immediately while the list revalidates or loses this post.
  const previewVisible = preview && status === "ready" &&
    posts.some(post => post.images.some(image => image.id === preview.id));
  useEffect(() => {
    if (preview && !previewVisible) photoDialog.current?.close();
  }, [preview, previewVisible]);
  const visibleCategories: readonly CommunityListingFilters["category"][] = rankingEnabled
    ? ["all", "popular", ...categories] : ["all", ...categories];
  const canShowBookmarks = showBookmarks && canShowMine && rankingEnabled;
  const mine = canShowMine && filters.mine;
  const bookmarks = canShowBookmarks && !!filters.bookmarks;
  const activeCategory = filters.category === "popular" && !rankingEnabled ? "all" : filters.category;
  const activeSort = filters.sort === "recommended" && !rankingEnabled ? "latest" : filters.sort;
  const orderedPosts = [...posts.filter(post => post.pinned), ...posts.filter(post => !post.pinned)];
  const statusMessage = status === "loading" ? copy.loading : status === "ready" && orderedPosts.length === 0 ? copy.empty : "";
  const dateFormat = new Intl.DateTimeFormat(numberLocales[locale], { dateStyle: "medium" });

  function update(changes: Partial<CommunityListingFilters>) {
    onChange({ ...filters, category: activeCategory, sort: activeSort, mine, bookmarks, page: 1, ...changes });
  }

  function openPhoto(photo: CommunityImage) {
    setPreview(photo);
    photoDialog.current?.showModal();
  }

  return <section className={styles.listing} aria-label={copy.title}>
    <div className={styles.toolbar}>
      <div className={styles.filters} role="group" aria-label={copy.title}>
        {visibleCategories.map(category => <button key={category} type="button"
          aria-pressed={activeCategory === category && !mine && !bookmarks}
          onClick={() => update({ category, mine: false, bookmarks: false,
            ...(category === "popular" ? { sort: "recommended" } : {}) })}>
          {category === "all" ? copy.all : labels[category]}
        </button>)}
        {canShowMine && <button type="button" aria-pressed={mine}
          onClick={() => update({ mine: !mine, category: "all", bookmarks: false })}>{copy.mine}</button>}
        {canShowBookmarks && <button type="button" aria-pressed={bookmarks}
          onClick={() => update({ bookmarks: !bookmarks, category: "all", mine: false })}>{engagement.bookmark}</button>}
      </div>
      <AppLink className={styles.write} href={localizedHref(locale, "/community/new")}>{copy.write}</AppLink>
    </div>

    <ListingSearch locale={locale} field={filters.field} query={filters.query} sort={activeSort}
      rankingEnabled={rankingEnabled} onSearch={query => update({ query })}
      onFieldChange={field => update({ field })} onSortChange={sort => update({ sort })} />

    <p className={statusMessage ? styles.message : styles.srOnly} role="status">{statusMessage}</p>
    {status === "error" && <div className={styles.message}>
      <p role="alert">{copy.unavailable}</p>
      <button type="button" onClick={onRetry}>{labels.retry}</button>
    </div>}
    {status === "ready" && orderedPosts.length > 0 && <ul className={styles.posts} aria-live="polite">
      {orderedPosts.map(post => {
        const photo = post.images.find(item => isCommunityId(item.id));
        const date = new Date(post.createdAt);
        return <li key={post.id}>
          <div className={styles.post}>
            <div className={styles.postBody}>
              <div className={styles.metadata}>
                {post.pinned && <strong className={styles.pinned}>{labels.pinned}</strong>}
                <span>{labels[post.category ?? "free"]}</span>
                {post.status !== "published" && <span>{copy[post.status]}</span>}
              </div>
              <h2><AppLink prefetch={false} href={localizedHref(locale, "/community/" + encodeURIComponent(post.id))}>{post.title}</AppLink></h2>
              <div className={styles.metadata}>
                <span>{post.authorType === "guest" && `[${guestLabels[locale]}] `}{post.alias}</span>
                {Number.isFinite(date.getTime()) && <time dateTime={post.createdAt}>{dateFormat.format(date)}</time>}
                <span>{copy.comments} {formatItems(locale, post.commentCount)}</span>
                {rankingEnabled && post.recommendationCount !== undefined && <span>{engagement.recommendations} {post.recommendationCount.toLocaleString(numberLocales[locale])}</span>}
              </div>
            </div>
            {photo && <ListingPhoto key={photo.id} photo={photo} alt="" fallback={labels.imageUnavailable}
              thumbnail={{ title: post.title, zoom: labels.zoom, retry: labels.retry, onOpen: () => openPhoto(photo) }} />}
          </div>
        </li>;
      })}
    </ul>}

    {status === "ready" && (filters.page > 1 || hasMore) && <div className={styles.pager}>
      {filters.page > 1 && <button type="button" onClick={() => update({ page: filters.page - 1 })}>{copy.previous}</button>}
      {hasMore && <button type="button" onClick={() => update({ page: filters.page + 1 })}>{copy.next}</button>}
    </div>}

    <dialog ref={photoDialog} aria-labelledby={headingId} className={styles.dialog}
      onClose={event => { if (!event.currentTarget.open) setPreview(null); }}>
      <div className={styles.dialogHeader}>
        <h2 id={headingId}>{labels.zoom}</h2>
        <button type="button" onClick={() => photoDialog.current?.close()}>{labels.close}</button>
      </div>
      {preview && previewVisible && <ListingPhoto key={preview.id} photo={preview}
        alt={getCommunityImageMessages(locale).alt} fallback={labels.imageUnavailable} />}
    </dialog>
  </section>;
}

function ListingSearch({ locale, field, query, sort, rankingEnabled, onSearch, onFieldChange, onSortChange }: {
  locale: Locale;
  field: CommunityListingFilters["field"];
  query: string;
  sort: CommunityListingFilters["sort"];
  rankingEnabled: boolean;
  onSearch: (query: string) => void;
  onFieldChange: (field: CommunityListingFilters["field"]) => void;
  onSortChange: (sort: CommunityListingFilters["sort"]) => void;
}) {
  const copy = getCommunityMessages(locale);
  const labels = getCommunityListingMessages(locale);
  const { search } = getMessages(locale).home;
  const [draft, setDraft] = useState(query);
  const [submittedQuery, setSubmittedQuery] = useState(query);
  if (query !== submittedQuery) {
    setSubmittedQuery(query);
    setDraft(query);
  }
  const input = useEarlyInput(draft, setDraft);
  return <form className={styles.search} autoComplete="off" onSubmit={event => {
    event.preventDefault();
    onSearch((input.current?.value ?? draft).trim());
  }}>
    <label className={styles.field}>{labels.searchBy}
      <select value={field} onChange={event => onFieldChange(event.target.value as CommunityListingFilters["field"])}>
        <option value="title">{copy.titleLabel}</option>
        <option value="body">{copy.bodyLabel}</option>
        <option value="author">{copy.author}</option>
      </select>
    </label>
    <label className={styles.field}>{labels.sort}
      <select value={sort} onChange={event => onSortChange(event.target.value as CommunityListingFilters["sort"])}>
        <option value="latest">{labels.latest}</option>
        {rankingEnabled && <option value="recommended">{labels.recommended}</option>}
        <option value="byComments">{labels.byComments}</option>
      </select>
    </label>
    <div className={styles.searchInput}>
      <input ref={input} type="search" autoComplete="off" maxLength={80} aria-label={search} value={draft}
        onChange={event => setDraft(event.target.value)} />
      <button type="submit">{search}</button>
    </div>
  </form>;
}

function ListingPhoto({ photo, alt, fallback, thumbnail }: {
  photo: CommunityImage; alt: string; fallback: string;
  thumbnail?: { title: string; zoom: string; retry: string; onOpen: () => void };
}) {
  const [failed, setFailed] = useState(false);
  const image = !failed && (
    <Image src={"/api/community/images/" + photo.id} alt={alt}
      width={photo.width} height={photo.height} unoptimized referrerPolicy="no-referrer"
      loading={thumbnail ? "lazy" : "eager"} onError={() => setFailed(true)}
      className={thumbnail ? styles.previewImage : styles.fullImage} />
  );
  if (thumbnail) {
    const label = (failed ? fallback + " · " + thumbnail.retry : thumbnail.zoom) + " · " + thumbnail.title;
    return (
      <button type="button" className={styles.thumbnail} aria-label={label}
        title={failed ? fallback : undefined} onClick={thumbnail.onOpen}>
        {failed ? <span className={styles.photoFallback} aria-hidden="true">▧</span> : image}
      </button>
    );
  }

  return <>
    {image}
    <p className={failed ? styles.photoFallback : styles.srOnly} role="status">{failed ? fallback : ""}</p>
  </>;
}
