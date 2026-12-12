export default function About({ therapist }) {
  return (
    <section aria-labelledby="about-heading" className="grid gap-10 md:grid-cols-[2fr_1fr]">
      <div>
        <h2 id="about-heading" className="font-display text-2xl font-bold text-pine-900">About {therapist.name}</h2>
        {therapist.bio ? (
          <p className="mt-4 max-w-prose whitespace-pre-line leading-relaxed text-slate-soft">{therapist.bio}</p>
        ) : (
          <p className="mt-4 text-slate-soft">This therapist has not added an introduction yet.</p>
        )}
      </div>
      <div>
        <h3 className="font-display text-lg font-bold text-pine-900">Works with</h3>
        {therapist.specializations.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {therapist.specializations.map((s) => (
              <li key={s} className="rounded-full bg-mist-200 px-3 py-1 text-sm font-medium text-pine-800">{s}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-slate-soft">No specializations listed.</p>
        )}
      </div>
    </section>
  );
}
