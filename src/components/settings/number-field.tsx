import { NumberInput } from "@/components/ui/number-input";

const inputClasses = "w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all font-medium text-slate-900";
const labelClasses = "block text-sm font-semibold text-slate-700 mb-1.5";

export function NumberField({
  id, label, value, range, onChange, suffix,
}: {
  id: string;
  label: string;
  value: number;
  range: { min: number; max: number };
  onChange: (value: number) => void;
  suffix?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClasses}>{label}</label>
      <div className="flex items-center gap-2">
        <NumberInput
          id={id}
          min={range.min}
          max={range.max}
          value={Number.isNaN(value) ? "" : String(value)}
          onChange={(next) => onChange(next === "" ? NaN : Number(next))}
          wrapperClassName="w-24"
          className={inputClasses}
        />
        {suffix && <span className="text-sm text-slate-600">{suffix}</span>}
      </div>
    </div>
  );
}
