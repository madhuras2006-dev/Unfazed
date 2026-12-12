import Button from '../components/common/Button.jsx';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
      <h1 className="font-display text-3xl font-bold text-pine-900">Page not found</h1>
      <p className="mt-3 text-slate-soft">The page you are looking for does not exist.</p>
      <Button to="/" className="mt-6">Back to home</Button>
    </div>
  );
}
