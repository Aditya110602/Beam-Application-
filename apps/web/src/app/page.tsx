import { redirect } from 'next/navigation';

export default function HomePage() {
  redirect(
    process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === 'true' ? '/launcher' : '/login',
  );
}
