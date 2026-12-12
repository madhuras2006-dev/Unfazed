import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import api from '../../api/axiosInstance.js';
import Field from '../../components/common/Field.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';
import Logo from '../../components/common/Logo.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { fmtDateTime } from '../../utils/time.js';

export default function Intake() {
  const { slug, token } = useParams();
  const [portal, setPortal] = useState(null);
  const [error, setError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [done, setDone] = useState(false);
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm({ defaultValues: { previousTherapy: 'no' } });

  useEffect(() => {
    api.get(`/portal/${token}`).then((r) => setPortal(r.data)).catch((e) => setError(e.response?.status === 404 ? 'This link is not valid any more. Please ask your therapist to send you a new one.' : e.userMessage));
  }, [token]);

  const onSubmit = async (v) => {
    setSubmitError('');
    try {
      await api.post(`/portal/${token}/intake`, {
        consent: v.consent,
        presentingConcern: v.presentingConcern,
        phone: v.phone,
        demographics: {
          dateOfBirth: v.dateOfBirth, gender: v.gender, occupation: v.occupation, city: v.city,
          emergencyContactName: v.emergencyContactName, emergencyContactPhone: v.emergencyContactPhone,
        },
        history: { previousTherapy: v.previousTherapy === 'yes', previousTherapyDetails: v.previousTherapyDetails, medications: v.medications, medicalHistory: v.medicalHistory, familyHistory: v.familyHistory },
      });
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (e) { setSubmitError(e.response?.data?.details?.[0]?.message || e.userMessage); }
  };

  const shell = (children) => (
    <div className="min-h-screen bg-mist-50">
      <header className="border-b border-mist-200 bg-white"><div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4"><Logo />{portal && <Link to={`/${slug}`} className="text-sm font-medium text-pine-900 underline">{portal.therapist.name}</Link>}</div></header>
      <main className="mx-auto max-w-3xl px-4 py-10">{children}</main>
    </div>
  );

  if (error) return shell(<Alert type="error">{error}</Alert>);
  if (!portal) return <PageLoader />;

  if (done) {
    return shell(
      <div className="rounded-2xl border border-mist-200 bg-white p-8 text-center">
        <div aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-moss-500 text-2xl text-white">✓</div>
        <h1 className="mt-4 font-display text-3xl font-bold text-pine-900">Thank you, {portal.client.name.split(' ')[0]}</h1>
        <p className="mt-2 text-slate-soft">Your form and consent have been saved. {portal.therapist.name} will see them before your first session.</p>
        <Button to={`/${slug}`} variant="secondary" className="mt-6">Back to {portal.therapist.name}</Button>
      </div>
    );
  }

  const prev = watch('previousTherapy') === 'yes';
  const tz = portal.client.timezone;

  return shell(
    <div>
      <h1 className="font-display text-3xl font-bold text-pine-900">Intake form</h1>
      <p className="mt-1 text-slate-soft">For {portal.client.name}, with {portal.therapist.name}. Only your therapist can see what you share here.</p>
      {portal.client.intakeCompleted && <div className="mt-4"><Alert type="info">You have already submitted this form. Submitting again will replace your answers and record your consent again.</Alert></div>}
      {portal.upcomingSessions.length > 0 && (
        <p className="mt-4 rounded-lg bg-mist-100 px-4 py-3 text-sm text-pine-900">Your next session: <strong>{fmtDateTime(portal.upcomingSessions[0].startAt, tz)}</strong> ({portal.upcomingSessions[0].service.name})</p>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-6" noValidate>
        <Alert type="error">{submitError}</Alert>

        <fieldset className="space-y-4 rounded-2xl border border-mist-200 bg-white p-6">
          <legend className="px-1 font-display text-lg font-bold text-pine-900">About you</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date of birth" type="date" {...register('dateOfBirth')} />
            <Field label="Gender" placeholder="How you describe yourself" {...register('gender')} />
            <Field label="Occupation" {...register('occupation')} />
            <Field label="City" {...register('city')} />
            <Field label="Phone" type="tel" {...register('phone')} />
          </div>
          <div className="grid gap-4 border-t border-mist-100 pt-4 sm:grid-cols-2">
            <Field label="Emergency contact name" error={errors.emergencyContactName?.message} {...register('emergencyContactName', { required: 'Please add an emergency contact' })} />
            <Field label="Emergency contact phone" type="tel" error={errors.emergencyContactPhone?.message} {...register('emergencyContactPhone', { required: 'Please add their phone number', minLength: { value: 6, message: 'Phone number looks too short' } })} />
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-2xl border border-mist-200 bg-white p-6">
          <legend className="px-1 font-display text-lg font-bold text-pine-900">What brings you here</legend>
          <Field as="textarea" rows={5} label="Tell us in your own words" hint="Share as much or as little as you like." error={errors.presentingConcern?.message}
            {...register('presentingConcern', { required: 'Please tell us a little about what brings you here', minLength: { value: 10, message: 'Please write at least a sentence' } })} />
        </fieldset>

        <fieldset className="space-y-4 rounded-2xl border border-mist-200 bg-white p-6">
          <legend className="px-1 font-display text-lg font-bold text-pine-900">History</legend>
          <div role="radiogroup" aria-label="Have you had therapy before?">
            <p className="mb-2 text-sm font-medium text-pine-900">Have you had therapy or counselling before?</p>
            <div className="flex gap-6 text-sm">
              <label className="flex items-center gap-2"><input type="radio" value="no" {...register('previousTherapy')} /> No</label>
              <label className="flex items-center gap-2"><input type="radio" value="yes" {...register('previousTherapy')} /> Yes</label>
            </div>
          </div>
          {prev && <Field as="textarea" rows={2} label="When, and what was it like?" {...register('previousTherapyDetails')} />}
          <Field as="textarea" rows={2} label="Current medications (if any)" {...register('medications')} />
          <Field as="textarea" rows={3} label="Relevant medical history" {...register('medicalHistory')} />
          <Field as="textarea" rows={3} label="Relevant family history" {...register('familyHistory')} />
        </fieldset>

        <fieldset className="rounded-2xl border border-mist-200 bg-white p-6">
          <legend className="px-1 font-display text-lg font-bold text-pine-900">Consent</legend>
          <p className="text-sm leading-relaxed text-slate-soft">{portal.consent.text}</p>
          <label className="mt-4 flex items-start gap-3 text-sm font-medium text-pine-900">
            <input type="checkbox" className="mt-1 h-4 w-4" aria-invalid={Boolean(errors.consent)} {...register('consent', { required: 'You need to agree to continue' })} />
            I have read and agree to the statement above.
          </label>
          {errors.consent && <p className="mt-1 text-xs text-danger">{errors.consent.message}</p>}
          <p className="mt-3 text-xs text-slate-soft">Your agreement is saved with the date and time (version {portal.consent.version}).</p>
        </fieldset>

        <Button type="submit" size="lg" loading={isSubmitting}>Submit form</Button>
      </form>
    </div>
  );
}
