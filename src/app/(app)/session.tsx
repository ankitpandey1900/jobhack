"use client";
import { createContext, useContext } from "react";

export type Session = { id: string; email: string; role: string } | null;
export const SessionContext = createContext<Session>(null);
export const useSession = () => useContext(SessionContext);
