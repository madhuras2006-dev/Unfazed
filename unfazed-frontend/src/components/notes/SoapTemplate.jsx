// Structured note templates. They only insert headings; the content stays plain rich text.
export const TEMPLATES = {
  freeform: { label: 'Freeform', html: '' },
  soap: {
    label: 'SOAP (Subjective, Objective, Assessment, Plan)',
    html: '<h3>Subjective</h3><p></p><h3>Objective</h3><p></p><h3>Assessment</h3><p></p><h3>Plan</h3><p></p>',
  },
  dap: {
    label: 'DAP (Data, Assessment, Plan)',
    html: '<h3>Data</h3><p></p><h3>Assessment</h3><p></p><h3>Plan</h3><p></p>',
  },
};

/** Format picker. Choosing SOAP or DAP on an empty note fills in the headings. */
export default function SoapTemplate({ format, onChange, disabled, locked = false, onLockedClick }) {
  return (
    <div>
      <label htmlFor="note-format" className="block text-sm font-medium text-pine-900">Note format</label>
      <select id="note-format" value={format} disabled={disabled} onChange={(e) => { if (locked && e.target.value !== 'freeform') { onLockedClick?.(); return; } onChange(e.target.value); }} className="mt-1.5 w-full rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm">
        {Object.entries(TEMPLATES).map(([key, t]) => <option key={key} value={key}>{t.label}{locked && key !== 'freeform' ? ' (not in your plan)' : ''}</option>)}
      </select>
    </div>
  );
}
