import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Tabs } from "@/components/ui";
import { usePermissions } from "@/lib/auth";
import { cairoToday } from "@/lib/data";
import {
  downloadProblems,
  downloadTemplate,
  exportAll,
  importColumns,
  readImport,
  type ImportKind,
  type ImportRead,
  type ParsedRow,
} from "@/lib/excel";
import { toastError } from "@/lib/errors";
import {
  importCamps,
  importMeetings,
  importParticipations,
  importVolunteers,
  type ImportResult,
} from "@/lib/importer";

/** Excel export / import, shown in the settings «البيانات والنسخ الاحتياطية» tab. */
export function DataSection() {
  const { can } = usePermissions();
  return (
    <div className="space-y-4">
      <ExportCard />
      {can("data.import") && <ImportCard />}
    </div>
  );
}

function ExportCard() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const n = await exportAll(cairoToday());
      toast.success(
        `اتنزّل: ${n.volunteers} متطوع و${n.participations} مشاركة و${n.slots} حصة`,
      );
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <FileSpreadsheet className="size-8 text-emerald-600" />
        <div className="min-w-0 flex-1">
          <p className="font-bold">تنزيل كل البيانات</p>
          <p className="text-sm text-muted">
            ملف Excel فيه 3 شيتات: المتطوعين (بالرقم القومي وبيانات المقابلة)،
            والمشاركات، وجدول الحصص.
          </p>
        </div>
        <Button onClick={run} loading={busy}>
          <Download className="size-4" /> تنزيل Excel
        </Button>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-700">
        <AlertTriangle className="size-3.5" /> الملف فيه بيانات شخصية. متبعتهوش
        لحد ومتسيبهوش على جهاز مش بتاعك.
      </p>
    </Card>
  );
}

const KIND_LABEL: Record<ImportKind, string> = {
  volunteers: "متطوعين",
  participations: "مشاركات",
  meetings: "اجتماعات",
  camps: "كامبات",
};

function ImportCard() {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<ImportKind>("volunteers");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [heads, setHeads] = useState<Omit<ImportRead, "rows"> | null>(null);
  // the rows of the last upload, to give back the ones that failed with their data
  const [sent, setSent] = useState<ParsedRow[]>([]);

  const reset = () => {
    setRows(null);
    setResult(null);
    setHeads(null);
    setFileName("");
    if (input.current) input.current.value = "";
  };
  const pickFile = async (file?: File) => {
    if (!file) return;
    setResult(null);
    setFileName(file.name);
    try {
      const r = await readImport(file, kind);
      setRows(r.rows);
      setHeads({ missing: r.missing, unknown: r.unknown });
    } catch (e) {
      setRows(null);
      setHeads(null);
      toast.error(e instanceof Error ? e.message : "الملف ده مش Excel مفهوم");
    }
  };

  const valid = rows?.filter((r) => !r.errors.length) ?? [];
  const invalid = rows?.filter((r) => r.errors.length) ?? [];

  const run = async () => {
    setProgress(0);
    try {
      const r =
        kind === "volunteers"
          ? await importVolunteers(valid, setProgress)
          : kind === "meetings"
            ? await importMeetings(valid, setProgress)
            : kind === "camps"
              ? await importCamps(valid, setProgress)
              : await importParticipations(valid, setProgress);
      setResult(r);
      setSent(rows ?? []);
      setRows(null);
      qc.invalidateQueries();
      toast.success(`اتضاف ${r.inserted}`);
    } catch (e) {
      toastError(e);
    } finally {
      setProgress(null);
    }
  };

  return (
    <Card>
      <p className="mb-3 font-bold">إضافة من Excel</p>
      <Tabs
        value={kind}
        onChange={(k) => {
          setKind(k);
          reset();
        }}
        tabs={[
          { value: "volunteers", label: "متطوعين جداد" },
          { value: "participations", label: "مشاركات" },
          { value: "meetings", label: "اجتماعات وأيام عائلية" },
          { value: "camps", label: "كامبات" },
        ]}
      />
      <ol className="mb-4 list-decimal space-y-1 ps-5 text-sm text-muted">
        <li>نزّل النموذج واملاه (فيه شيت تعليمات).</li>
        <li>ارفعه هنا، وهتشوف الصفوف السليمة والغلط قبل أي إضافة.</li>
        <li>
          اضغط «إضافة».{" "}
          {kind === "volunteers"
            ? "المتطوع اللي تليفونه أو إيميله أو رقمه القومي متسجل بيتخطّى."
            : kind === "camps"
              ? "الكامب بيتعمل لو مش موجود، وحضور كل واحد بيتأكد ويتسجل في ملفه."
              : kind === "meetings"
                ? "كل حاضر بيتسجله المشاركة في المتابعة لوحده، والاجتماع المتسجل قبل كده بيتخطّى."
                : "المشاركة المتسجلة قبل كده بتتخطّى."}
        </li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() => downloadTemplate(kind).catch(toastError)}
        >
          <Download className="size-4" /> نموذج {KIND_LABEL[kind]}
        </Button>
        <Button variant="secondary" onClick={() => input.current?.click()}>
          <Upload className="size-4" /> {fileName ? "ملف تاني" : "ارفع الملف"}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0])}
        />
      </div>
      <p className="mt-2 text-xs text-muted">
        الأعمدة:{" "}
        {importColumns(kind)
          .map((c) => c.header + (c.required ? " *" : ""))
          .join("، ")}
      </p>

      {rows &&
        heads &&
        (heads.unknown.length > 0 || heads.missing.length > 0) && (
          <div className="mt-4 space-y-1 rounded-xl bg-orange-50 p-3 text-xs text-orange-800">
            {heads.unknown.length > 0 && (
              <p>
                أعمدة مش معروفة ومش هتترفع: {heads.unknown.join("، ")} (لو اسمها
                مكتوب غلط صلّحه زي النموذج)
              </p>
            )}
            {heads.missing.length > 0 && (
              <p>
                أعمدة مش موجودة في الملف (هتفضل فاضية):{" "}
                {heads.missing.join("، ")}
              </p>
            )}
          </div>
        )}
      {rows && (
        <div className="mt-4 rounded-xl border border-line p-3">
          <p className="text-sm">
            <span className="font-semibold">{fileName}</span>: {rows.length} صف
            ·{" "}
            <span className="font-bold text-emerald-700">
              {valid.length} سليم
            </span>
            {invalid.length > 0 && (
              <span className="font-bold text-red-600">
                {" "}
                · {invalid.length} فيه غلط
              </span>
            )}
          </p>
          {invalid.length > 0 && (
            <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto text-xs text-red-700">
              {invalid.slice(0, 100).map((r) => (
                <li key={r.line}>
                  صف {r.line}: {r.errors.join("، ")}
                </li>
              ))}
            </ul>
          )}
          {valid.length > 0 && (
            <>
              <p className="mt-2 text-xs text-muted">
                أول صفوف:{" "}
                {valid
                  .slice(0, 3)
                  .map((r) =>
                    String(
                      r.values.full_name_ar ??
                        (kind === "meetings"
                          ? `${r.values.meeting_date} · ${r.values.committee}`
                          : kind === "camps"
                            ? `${r.values.kind} · ${r.values.camp_date}`
                            : null) ??
                        `${r.values.volunteer_code ?? r.values.volunteer_name} · ${r.values.activity_date} · ${r.values.event}`,
                    ),
                  )
                  .join(" — ")}
              </p>
              <Button
                className="mt-3"
                onClick={run}
                loading={progress !== null}
              >
                {progress !== null
                  ? `بيضيف ${progress} من ${valid.length}`
                  : `إضافة ${valid.length} ${KIND_LABEL[kind]}`}
              </Button>
              {invalid.length > 0 && (
                <p className="mt-1 text-xs text-muted">
                  الصفوف السليمة بس هي اللي هتتضاف. الغلط تقدر تنزّله في ملف
                  لوحده بعد الإضافة، تصلّحه وترفعه تاني.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {result && (
        <div className="mt-4 space-y-2 rounded-xl bg-surface p-3 text-sm">
          <p className="flex items-center gap-1.5 font-bold text-emerald-700">
            <Check className="size-4" /> اتضاف {result.inserted}
          </p>
          {result.skipped.length > 0 && (
            <details>
              <summary className="cursor-pointer text-muted">
                اتخطّى {result.skipped.length} لأنهم متسجلين قبل كده
              </summary>
              <ul className="mt-1 max-h-40 overflow-y-auto text-xs">
                {result.skipped.map((s) => (
                  <li key={s.line}>
                    صف {s.line}: {s.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {(result.warnings?.length ?? 0) > 0 && (
            <details open>
              <summary className="cursor-pointer text-amber-700">
                {result.warnings!.length} اتسجلوا ناقصين حاجة
              </summary>
              <ul className="mt-1 max-h-40 overflow-y-auto text-xs">
                {result.warnings!.map((s) => (
                  <li key={s.line}>
                    صف {s.line}: {s.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {(result.failed.length > 0 || sent.some((r) => r.errors.length)) && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                downloadProblems(kind, [
                  ...sent
                    .filter((r) => r.errors.length)
                    .map((r) => ({
                      line: r.line,
                      values: r.values,
                      reason: r.errors.join("، "),
                    })),
                  ...result.failed.map((f) => ({
                    line: f.line,
                    values: sent.find((r) => r.line === f.line)?.values ?? {},
                    reason: f.reason,
                  })),
                ]).catch(toastError)
              }
            >
              <Download className="size-4" /> نزّل اللي مدخلش (مع السبب) عشان
              تصلّحه
            </Button>
          )}
          {sent.some((r) => r.errors.length) && (
            <p className="text-xs text-red-700">
              {sent.filter((r) => r.errors.length).length} صف مترفعش لأن فيه غلط
              في البيانات
            </p>
          )}
          {result.failed.length > 0 && (
            <div className="text-xs text-red-700">
              <p className="font-semibold">
                {result.failed.length} فيهم مشكلة:
              </p>
              <ul className="max-h-40 overflow-y-auto">
                {result.failed.map((f) => (
                  <li key={f.line}>
                    صف {f.line}: {f.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
