import type { Role } from "./api";
export type Look = { src: string };
export const looks: Look[] = ["s0", "s1", "s2", "s3"].map((n) => ({ src: `/art/${n}.png` }));
export function Person({ src, x, y, width = 120, className }: Look & { x?: number; y?: number; width?: number; className?: string }) {
  return <svg x={x} y={y} width={width} height={width} viewBox="0 0 100 100" className={className} aria-hidden="true"><image href={src} width="100" height="100" /></svg>;
}
const Art = ({ n, x, y, s }: { n: string; x: number; y: number; s: number }) => <image href={`/art/${n}.png`} x={x} y={y} width={s} height={s} />;
export const ClassGroup = () => (
  <svg viewBox="0 0 600 380" className="h-full w-full" aria-hidden="true">
    <path d="M90 90C190-10 330 60 440 35s150 90 130 180-60 160-190 140-220 30-300-50S20 160 90 90Z" fill="#dcecfa" />
    <Art n="s1" x={70} y={130} s={170} /><Art n="s3" x={370} y={130} s={170} /><Art n="s0" x={170} y={175} s={180} /><Art n="s2" x={290} y={185} s={170} />
    <Art n="rocket" x={440} y={30} s={100} /><Art n="books" x={80} y={40} s={90} /><Art n="trophy" x={245} y={45} s={120} />
  </svg>
);

// Use the API role codes rather than guessing roles from a profile name.
export const roleLabels: Record<Role, string> = { STUDENT: "Student", PARENT: "Parent", TEACHER: "Teacher", COORDINATOR: "Coordinator", SCHOOL_ADMIN: "School admin", CONTENT_REVIEWER: "Content reviewer", SUPER_ADMIN: "Super admin", SUPPORT: "Support" };
