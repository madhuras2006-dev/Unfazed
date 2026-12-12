import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import AuthShell from './AuthShell.jsx';
import Field from '../../components/common/Field.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';

export default function Login() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  if (isAuthenticated) return <Navigate to={location.state?.from || "/dashboard"} replace />;

  const onSubmit = async (data) => {
    setServerError('');
    try {
      await login(data);
      navigate(location.state?.from || '/dashboard', { replace: true });
    } catch (err) {
      setServerError(err.userMessage);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to manage your practice."
      footer={<>New to Unfazed? <Link to="/register" className="font-semibold text-pine-900 underline">Create your link</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Alert type="error">{serverError}</Alert>
        <Field label="Email" type="email" autoComplete="email" error={errors.email?.message}
          {...register('email', { required: 'Enter your email', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
        <Field label="Password" type="password" autoComplete="current-password" error={errors.password?.message}
          {...register('password', { required: 'Enter your password' })} />
        <Button type="submit" loading={isSubmitting} className="w-full">Log in</Button>
      </form>
    </AuthShell>
  );
}
