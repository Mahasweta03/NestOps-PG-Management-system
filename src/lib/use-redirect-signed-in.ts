import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

/** Sends signed-in users from the login and register pages to their dashboard. */
export function useRedirectSignedIn() {
  const router = useRouter();
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading && user) router.replace(`/${user.role}/dashboard`);
  }, [user, loading, router]);
}
