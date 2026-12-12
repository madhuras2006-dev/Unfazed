import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import api from '../../api/axiosInstance.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Field from '../../components/common/Field.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import { splitList } from '../../utils/format.js';

const DURATIONS = [30, 45, 60, 90];

const toForm = (t) => ({
  name: t.name,
  title: t.title,
  tagline: t.tagline,
  bio: t.bio,
  city: t.city,
  photoUrl: t.photoUrl,
  slug: t.slug,
  specializations: t.specializations.join(', '),
  languages: t.languages.join(', '),
  services: t.services.map((s) => ({ name: s.name, description: s.description, durationMinutes: s.durationMinutes, priceRupees: s.pricePaise / 100 })),
});

export default function Profile() {
  const { therapist, setTherapist } = useAuth();
  const [saved, setSaved] = useState(false);
  const [serverError, setServerError] = useState('');
  const [slugState, setSlugState] = useState({ status: 'idle', reason: '' });

  const { register, control, handleSubmit, watch, reset, formState: { errors, isSubmitting, isDirty } } = useForm({ defaultValues: toForm(therapist) });
  const { fields, append, remove } = useFieldArray({ control, name: 'services' });

  // Check slug availability while the user types (debounced).
  const slug = watch('slug');
  useEffect(() => {
    if (!slug || slug === therapist.slug) { setSlugState({ status: 'idle', reason: '' }); return undefined; }
    setSlugState({ status: 'checking', reason: '' });
    const timer = setTimeout(() => {
      api.get(`/therapists/slug-check/${encodeURIComponent(slug.toLowerCase())}`)
        .then((res) => setSlugState({ status: res.data.available ? 'ok' : 'bad', reason: res.data.reason || '' }))
        .catch(() => setSlugState({ status: 'idle', reason: '' }));
    }, 400);
    return () => clearTimeout(timer);
  }, [slug, therapist.slug]);

  const onSubmit = async (v) => {
    setServerError('');
    setSaved(false);
    try {
      const payload = {
        name: v.name,
        title: v.title,
        tagline: v.tagline,
        bio: v.bio,
        city: v.city,
        photoUrl: v.photoUrl,
        slug: v.slug,
        specializations: splitList(v.specializations),
        languages: splitList(v.languages),
        services: v.services.map((s) => ({
          name: s.name,
          description: s.description || '',
          durationMinutes: Number(s.durationMinutes),
          pricePaise: Math.round(Number(s.priceRupees) * 100),
        })),
      };
      const res = await api.put('/therapists/me', payload);
      setTherapist(res.data.therapist);
      reset(toForm(res.data.therapist));
      setSaved(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setServerError(err.response?.data?.details?.[0]?.message || err.userMessage);
    }
  };

  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-pine-900">Profile & link</h1>
      <p className="mt-1 text-slate-soft">This is what clients see on your page.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-8" noValidate>
        <div className="space-y-3">
          <Alert type="success">{saved && 'Profile saved. Your page is up to date.'}</Alert>
          <Alert type="error">{serverError}</Alert>
        </div>

        <section className="space-y-4 rounded-2xl border border-mist-200 bg-white p-6">
          <h2 className="font-display text-xl font-bold text-pine-900">Basics</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" error={errors.name?.message} {...register('name', { required: 'Enter your name', minLength: { value: 2, message: 'Name is too short' } })} />
            <Field label="Title" placeholder="Clinical Psychologist" {...register('title', { maxLength: 100 })} />
            <Field label="City" placeholder="Bengaluru" {...register('city')} />
            <Field label="Photo URL" placeholder="https://..." hint="Optional. Leave blank to show your initials." error={errors.photoUrl?.message}
              {...register('photoUrl', { pattern: { value: /^$|^https?:\/\/\S+$/, message: 'Enter a full link starting with https://' } })} />
          </div>
          <Field label="One-line introduction" hint="Up to 160 characters" error={errors.tagline?.message}
            {...register('tagline', { maxLength: { value: 160, message: 'Keep it under 160 characters' } })} />
          <Field as="textarea" rows={6} label="About you" error={errors.bio?.message}
            {...register('bio', { maxLength: { value: 3000, message: 'Keep it under 3000 characters' } })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Specializations" hint="Separate with commas" placeholder="Anxiety, Burnout, CBT" {...register('specializations')} />
            <Field label="Languages" hint="Separate with commas" placeholder="English, Hindi" {...register('languages')} />
          </div>
        </section>

        <section className="rounded-2xl border border-mist-200 bg-white p-6">
          <h2 className="font-display text-xl font-bold text-pine-900">Your link</h2>
          <div className="mt-4">
            <label htmlFor="slug" className="mb-1.5 block text-sm font-medium text-pine-900">Page address</label>
            <div className="flex items-center rounded-lg border border-mist-200 bg-white focus-within:border-moss-500">
              <span className="pl-3 text-sm text-slate-soft">{window.location.host}/</span>
              <input id="slug" className="min-w-0 flex-1 bg-transparent py-2.5 pr-3 text-sm focus:outline-none" {...register('slug', { required: 'Choose a link', pattern: { value: /^[a-zA-Z0-9]+(-[a-zA-Z0-9]+)*$/, message: 'Use letters, numbers and single hyphens' }, minLength: { value: 3, message: 'Use at least 3 characters' } })} />
            </div>
            <p className={`mt-1 text-xs ${slugState.status === 'bad' ? 'text-danger' : 'text-slate-soft'}`} aria-live="polite">
              {errors.slug?.message ||
                (slugState.status === 'checking' && 'Checking...') ||
                (slugState.status === 'ok' && 'This link is available') ||
                (slugState.status === 'bad' && (slugState.reason || 'Not available')) ||
                'Changing your link breaks any old links you have shared.'}
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-mist-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-pine-900">Sessions you offer</h2>
            <Button type="button" variant="secondary" size="sm" onClick={() => append({ name: '', description: '', durationMinutes: 60, priceRupees: 1500 })} disabled={fields.length >= 10}>Add session</Button>
          </div>
          {fields.length === 0 && <p className="mt-4 text-sm text-slate-soft">No sessions yet. Add one so clients can see your fees.</p>}
          <div className="mt-4 space-y-4">
            {fields.map((f, i) => (
              <div key={f.id} className="rounded-xl border border-mist-200 bg-mist-50 p-4">
                <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
                  <Field label="Session name" error={errors.services?.[i]?.name?.message} {...register(`services.${i}.name`, { required: 'Name this session', minLength: { value: 2, message: 'Too short' } })} />
                  <div>
                    <label htmlFor={`dur-${i}`} className="mb-1.5 block text-sm font-medium text-pine-900">Length</label>
                    <select id={`dur-${i}`} className="w-full rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm" {...register(`services.${i}.durationMinutes`)}>
                      {DURATIONS.map((d) => <option key={d} value={d}>{d} minutes</option>)}
                    </select>
                  </div>
                  <Field label="Fee (INR)" type="number" min="0" step="1" error={errors.services?.[i]?.priceRupees?.message}
                    {...register(`services.${i}.priceRupees`, { required: 'Set a fee', min: { value: 0, message: 'Cannot be negative' } })} />
                </div>
                <Field className="mt-3" label="Short description" {...register(`services.${i}.description`, { maxLength: 300 })} />
                <Button type="button" variant="ghost" size="sm" className="mt-3 text-danger" onClick={() => remove(i)}>Remove session</Button>
              </div>
            ))}
          </div>
        </section>

        <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-mist-200 bg-mist-50/95 px-4 py-4 backdrop-blur sm:-mx-8 sm:px-8">
          <Button type="submit" loading={isSubmitting} disabled={!isDirty || slugState.status === 'bad'}>Save changes</Button>
          {isDirty && <span className="text-sm text-slate-soft">You have unsaved changes</span>}
        </div>
      </form>
    </div>
  );
}
