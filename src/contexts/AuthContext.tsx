"use client";
import React, { createContext, useContext, useState, useEffect, useCallback } from "react";

interface User {
  id: string;
  name: string;
  email: string;
  role: "owner" | "tenant" | "staff";
  phone?: string | null;
  tenantId?: string | null;
  /** Staff only: null until an owner adds them to a property. */
  propertyName?: string | null;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (data: { name: string; email: string; phone: string; password: string }) => Promise<{ success: boolean; error?: string }>;
  replaceToken: (token: string) => void;
  updateUser: (changes: Partial<User>) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => (
    typeof window !== "undefined" ? localStorage.getItem("nestops_token") : null
  ));
  const [loading, setLoading] = useState(true);

  const fetchMe = useCallback(async (t: string) => {
    try {
      const res = await fetch("/api/auth/me", {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setUser(data.data);
          return true;
        }
      }
    } catch {}
    localStorage.removeItem("nestops_token");
    setToken(null);
    setUser(null);
    return false;
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem("nestops_token");
    if (stored) {
      fetchMe(stored).finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [fetchMe]);

  const login = async (email: string, password: string) => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (data.success) {
        const { token: t, user: u } = data.data;
        localStorage.setItem("nestops_token", t);
        setToken(t);
        setUser(u);
        // Fetch full profile for tenantId
        await fetchMe(t);
        return { success: true };
      }
      return { success: false, error: data.error || "Login failed" };
    } catch {
      return { success: false, error: "Network error" };
    }
  };

  const register = async (data: { name: string; email: string; phone: string; password: string }) => {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (result.success) {
        const { token: t, user: u } = result.data;
        localStorage.setItem("nestops_token", t);
        setToken(t);
        setUser(u);
        await fetchMe(t);
        return { success: true };
      }
      return { success: false, error: result.error || "Registration failed" };
    } catch {
      return { success: false, error: "Network error" };
    }
  };

  /** Keeps this browser signed in after a password change, which ends every earlier session. */
  const replaceToken = (t: string) => {
    localStorage.setItem("nestops_token", t);
    setToken(t);
  };

  const updateUser = (changes: Partial<User>) => setUser(current => current && { ...current, ...changes });

  const logout = () => {
    localStorage.removeItem("nestops_token");
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, replaceToken, updateUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
