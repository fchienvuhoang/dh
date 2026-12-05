import { HeartHandshake } from "lucide-react";

export function PublicPageFooter({ isMetta }: { isMetta: boolean }) {
  return (
    <footer className="public-footer">
      <HeartHandshake size={22} strokeWidth={1.4} />
      <p>Mỗi tâm lành, một duyên đẹp.</p>
      <span>{isMetta ? "Metta" : "Dhamma Group"} · Cùng nhau vun bồi thiện pháp</span>
    </footer>
  );
}
