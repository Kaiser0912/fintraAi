"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import { clearCache, setCacheUser } from "@/lib/cache";

type AuthContextValue = {
  user: User | null;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({
  initialUser,
  children,
}: {
  initialUser: User | null;
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<User | null>(initialUser);
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  // Instant tabs cache belongs to whoever is signed in (see lib/cache). Set
  // during render so screens never read the previous user's data.
  if (typeof window !== "undefined") setCacheUser(user?.id ?? null);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  const signOut = async () => {
    // Android app: stop reading bank SMS and drop anything waiting, so the
    // next person to sign in on this phone never gets your payments (FIN-21).
    await import("@/lib/autoLog").then((m) => m.setSmsReading(false)).catch(() => {});
    // ...and drop scheduled reminders about your payments (FIN-45).
    await import("@/lib/notifications").then((m) => m.cancelAllNotifications()).catch(() => {});
    await supabase.auth.signOut();
    clearCache();
    setUser(null);
    router.push("/");
    router.refresh();
  };

  return (
    <AuthContext.Provider value={{ user, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (ctx === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
