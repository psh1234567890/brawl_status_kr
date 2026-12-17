import Home from "../components/HomePage";
import { getCatalogNames } from "../utils/catalogNames";

export default function HomePage() {
  return <Home locale="ko" catalog={getCatalogNames("ko")} />;
}
