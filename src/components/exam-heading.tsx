import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EXAMS, YEARS, type Exam } from "@/lib/exams";

export function ExamHeading({ title, exam, year, onExam, onYear }: {
  title: string; exam: Exam; year: number; onExam: (exam: string) => void; onYear: (year: number) => void;
}) {
  return <header className="flex flex-wrap items-center gap-2">
    <h1 className="text-2xl font-bold tracking-tight text-primary-deep sm:text-3xl">{title} <span aria-hidden>—</span></h1>
    <Select value={exam} onValueChange={onExam}>
      <SelectTrigger aria-label="Mtihani" className="w-24 font-semibold"><SelectValue>{exam}</SelectValue></SelectTrigger>
      <SelectContent>{EXAMS.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
    </Select>
    <Select value={String(year)} onValueChange={v => onYear(Number(v))}>
      <SelectTrigger aria-label="Mwaka" className="w-24 font-semibold"><SelectValue>{year}</SelectValue></SelectTrigger>
      <SelectContent>{YEARS.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
    </Select>
  </header>;
}
