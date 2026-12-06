import type { ReactNode } from 'react';
import { Field, Input, Select, Textarea } from '../../components/ui/fields';

/** A labelled text input wired to Field's hint and error. */
export function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  type = 'text',
  inputMode,
  autoComplete,
  lang,
  className,
}: {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  type?: 'text' | 'date' | 'time' | 'tel' | 'email' | 'number';
  inputMode?: 'text' | 'tel' | 'numeric' | 'email';
  autoComplete?: string;
  lang?: string;
  className?: string;
}) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          type={type}
          inputMode={inputMode}
          autoComplete={autoComplete}
          lang={lang}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          aria-required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

/** A labelled select; `placeholder` adds an empty first option. */
export function SelectField({
  label,
  value,
  onChange,
  options,
  error,
  hint,
  required,
  placeholder,
  className,
}: {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  placeholder?: string;
  className?: string;
}) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {({ id, describedBy, invalid }) => (
        <Select
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          aria-required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

/** A labelled multi-line text box. */
export function TextAreaField({
  label,
  value,
  onChange,
  error,
  hint,
  rows = 3,
  maxLength,
  disabled,
  lang,
  className,
}: {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: ReactNode;
  rows?: number;
  maxLength?: number;
  disabled?: boolean;
  lang?: string;
  className?: string;
}) {
  return (
    <Field label={label} error={error} hint={hint} className={className}>
      {({ id, describedBy, invalid }) => (
        <Textarea
          id={id}
          rows={rows}
          maxLength={maxLength}
          disabled={disabled}
          lang={lang}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}
