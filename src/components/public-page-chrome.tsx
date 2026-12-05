import Link from "next/link";
import { ArrowLeft, HeartHandshake } from "lucide-react";

export function PublicPageNav({ isMetta, detail = false }: { isMetta: boolean; detail?: boolean }) {
  return (
    <nav className="public-nav" aria-label="Điều hướng công khai">
      <Link href="/thien-phap" className="public-brand">
        <span className="public-brand-icon"><HeartHandshake size={22} strokeWidth={1.5} /></span>
        <span>{isMetta ? "Metta" : "Dhamma"}<small>CÙNG GIEO DUYÊN LÀNH</small></span>
      </Link>
      {detail ? <Link href="/thien-phap" className="public-back"><ArrowLeft size={16} /><span>Các thiện pháp</span></Link> : <span className="public-nav-caption">Tâm lành · Việc thiện</span>}
    </nav>
  );
}

export function PublicPageFooter({ isMetta }: { isMetta: boolean }) {
  return (
    <footer className="public-footer">
      <HeartHandshake size={22} strokeWidth={1.4} />
      <p>Mỗi tâm lành, một duyên đẹp.</p>
      <span>{isMetta ? "Metta" : "Dhamma Group"} · Cùng nhau vun bồi thiện pháp</span>
    </footer>
  );
}
