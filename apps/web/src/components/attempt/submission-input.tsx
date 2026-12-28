import type { SubmissionField } from '../solver/submission-fields';
import { Field, TextArea, TextInput } from '../ui/fields';

interface SubmissionInputProps {
  readonly id: string;
  readonly field: SubmissionField;
  readonly value: string;
  readonly error?: string;
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
}

export function SubmissionInput({
  id,
  field,
  value,
  error,
  disabled,
  onChange,
}: SubmissionInputProps) {
  const label = field.label + (field.optional ? ' (선택)' : '');
  const validity = {
    'aria-invalid': Boolean(error),
    'aria-describedby': error ? id + '-error' : undefined,
  };
  if (field.kind === 'choice') {
    const selected = new Set(value.split('\n'));
    return (
      <fieldset
        className="grid min-w-0 gap-2"
        disabled={disabled}
        {...validity}
      >
        <legend className="label-field mb-2">{label}</legend>
        {field.options.map((option, index) => (
          <label
            className="text-chat flex items-start gap-2 cursor-pointer"
            key={option}
          >
            <input
              aria-describedby={validity['aria-describedby']}
              id={index === 0 ? id : undefined}
              className="mt-1 shrink-0"
              type={field.multiple ? 'checkbox' : 'radio'}
              name={id}
              value={option}
              checked={selected.has(option)}
              onChange={(event) => {
                if (!field.multiple) {
                  onChange(option);
                  return;
                }
                const checked = event.target.checked;
                const next = field.options.filter((item) =>
                  item === option ? checked : selected.has(item),
                );
                onChange(next.join('\n'));
              }}
            />
            {option}
          </label>
        ))}
      </fieldset>
    );
  }

  const input = { id, value, required: !field.optional, disabled, ...validity };
  if (field.kind === 'url') {
    return (
      <Field label={label}>
        <TextInput
          {...input}
          type="url"
          placeholder="https://"
          onChange={(e) => onChange(e.target.value)}
        />
      </Field>
    );
  }
  const short =
    field.format && field.format !== 'text' && field.format !== 'json-array';
  const mode =
    field.format === 'integer'
      ? 'numeric'
      : field.format === 'decimal'
        ? 'decimal'
        : 'text';
  return (
    <Field label={label}>
      {short ? (
        <TextInput
          {...input}
          inputMode={mode}
          maxLength={field.maxLength}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <TextArea
          {...input}
          rows={field.format === 'json-array' ? 7 : 3}
          spellCheck={field.format === 'json-array' ? false : undefined}
          maxLength={field.maxLength}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {field.maxLength && (
        <span className="text-chat text-muted text-right">
          {value.length} / {field.maxLength}자
        </span>
      )}
    </Field>
  );
}
