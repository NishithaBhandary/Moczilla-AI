import Link from "next/link";
import Image from "next/image";
// Client component for selecting interview-only avatar
import AvatarChooser from "@/components/AvatarChooser";
import { ReactNode } from "react";
import { redirect } from "next/navigation";

import { isAuthenticated, getCurrentUser } from "@/lib/actions/auth.action";

const Layout = async ({ children }: { children: ReactNode }) => {
  let isUserAuthenticated = false;
  if (process.env.NODE_ENV === 'production') {
    try {
      isUserAuthenticated = await isAuthenticated();
    } catch (err) {
      console.error('Auth check failed in root layout:', err);
      isUserAuthenticated = false;
    }
    if (!isUserAuthenticated) redirect("/sign-in");
  } else {
    // In development, don't redirect so you can test flows without a valid session cookie
    isUserAuthenticated = true;
  }

  let user: User | null = null;
  try {
    user = await getCurrentUser();
  } catch (err) {
    console.warn('getCurrentUser failed in Layout, showing fallback avatar:', err);
    user = null;
  }

  return (
    <div className="root-layout">
      <nav className="flex items-center justify-between py-4">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/logo.svg" alt="MockMate Logo" width={38} height={32} />
          <h2 className="text-primary-100">Mockzilla</h2>
        </Link>

        <div className="flex items-center gap-4">
          {/* Right-side: profile avatar chooser (session-only for interview) */}
          <div>
            {/* AvatarChooser handles sessionStorage and preview */}
            <AvatarChooser fallback={user?.photoURL || '/user-avatar.png'} />
          </div>
        </div>
      </nav>

      {children}
    </div>
  );
};

export default Layout;
