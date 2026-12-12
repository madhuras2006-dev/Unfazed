import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import api from '../../api/axiosInstance.js';
import Field from '../common/Field.jsx';
import Button from '../common/Button.jsx';
import Alert from '../common/Alert.jsx';

const CONCERNS = ['Anxiety', 'Depression', 'Burnout', 'Relationships', 'Couples counselling', 'Work stress', 'Life transitions'];
const LANGUAGES = ['English', 'Hindi', 'Tamil', 'Malayalam', 'Kannada', 'Telugu', 'Marathi', 'Bengali'];
const sel = 'w-full rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm';

/** "Find me a therapist": Unfazed matches the enquiry to a therapist (lead distribution service). */
export default function FindTherapist() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const onSubmit = async (v) => {
    setError('');
    try { const r = await api.post('/leads/public', v); setResult(r.data); } catch (e) { setError(e.response?.data?.details?.[0]?.message || e.userMessage); }
  };
  if (result) {
    return (
      <div className="rounded-2xl bg-white p-6" role="status">
        <p className="font-display text-xl font-bold text-pine-900">{result.message}</p>
        {result.therapist ? <Link to={`/${result.therapist.slug}`} className="mt-3 inline-block font-semibold text-pine-900 underline">View {result.therapist.name}'s page</Link> : <p className="mt-2 text-sm text-slate-soft">We will email you when we find a good match.</p>}
      </div>
    );
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 rounded-2xl bg-white p-6" noValidate>
      <Alert type="error">{error}</Alert>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" error={errors.name?.message} {...register('name', { required: 'Enter your name', minLength: { value: 2, message: 'Name is too short' } })} />
        <Field label="Email" type="email" error={errors.email?.message} {...register('email', { required: 'Enter your email', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
        <div><label htmlFor="concern" className="mb-1.5 block text-sm font-medium text-pine-900">What would you like help with?</label>
          <select id="concern" className={sel} {...register('concern')}><option value="">Not sure yet</option>{CONCERNS.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label htmlFor="language" className="mb-1.5 block text-sm font-medium text-pine-900">Preferred language</label>
          <select id="language" className={sel} {...register('language')}><option value="">Any</option>{LANGUAGES.map((c) => <option key={c}>{c}</option>)}</select></div>
      </div>
      <Button type="submit" loading={isSubmitting}>Match me with a therapist</Button>
    </form>
  );
}
