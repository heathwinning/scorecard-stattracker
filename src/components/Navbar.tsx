"use client";

import { useAuth } from "./AuthProvider";
import { useFirstPlayer } from "./first-player/FirstPlayerProvider";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { HiOutlineTemplate, HiOutlineClipboardList, HiOutlineViewGrid, HiOutlineMenu, HiOutlineX, HiOutlineChartBar, HiOutlineUserGroup } from "react-icons/hi";

const navLinks = [
  { href: "/dashboard", label: "Dashboard", icon: HiOutlineViewGrid },
  { href: "/scorecards", label: "Scorecards", icon: HiOutlineTemplate },
  { href: "/scores", label: "My Scores", icon: HiOutlineClipboardList },
  { href: "/statistics", label: "Statistics", icon: HiOutlineChartBar },
];

export default function Navbar() {
  const { user, loading, isGuest, signIn, logout } = useAuth();
  const { openPicker } = useFirstPlayer();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [appMenuOpen, setAppMenuOpen] = useState(false);

  const hasAccess = !!(user || isGuest);
  const visibleNavLinks = isGuest
    ? navLinks.filter((link) => link.href !== "/dashboard")
    : navLinks;

  return (
    <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-slate-200/60">
      <div className="max-w-6xl mx-auto px-3 h-12 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setAppMenuOpen(!appMenuOpen);
              }}
              className="flex items-center justify-center w-9 h-9 rounded-lg hover:bg-slate-100 transition-colors"
              aria-label="Menu"
              aria-expanded={appMenuOpen}
            >
              {appMenuOpen ? <HiOutlineX className="w-5 h-5 text-slate-600" /> : <HiOutlineMenu className="w-5 h-5 text-slate-600" />}
            </button>
            {appMenuOpen && (
              <div className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white shadow-xl motion-safe:animate-fade-in">
                <div className="space-y-1 p-3">
                  {hasAccess && (
                    <div className="space-y-1 sm:hidden">
                      {visibleNavLinks.map((link) => {
                        const isActive = pathname.startsWith(link.href);
                        const Icon = link.icon;
                        return (
                          <Link key={link.href} href={link.href} onClick={() => setAppMenuOpen(false)}
                            className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                              isActive ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50"
                            }`}>
                            <Icon className="w-5 h-5" />{link.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                  <button type="button" onClick={() => {
                    setAppMenuOpen(false);
                    openPicker();
                  }} className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50">
                    <HiOutlineUserGroup aria-hidden="true" className="h-5 w-5" />First player
                  </button>
                </div>
                {isGuest && (
                  <div className="border-t border-slate-100 px-4 py-3 sm:hidden">
                    <span className="text-xs text-slate-400">Signed in as <span className="font-medium text-slate-600">Guest</span></span>
                  </div>
                )}
              </div>
            )}
          </div>
          <Link href="/" className="flex items-center gap-2 group shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold text-sm shadow-sm shadow-indigo-200 group-hover:shadow-md group-hover:scale-105 transition-all">
              S
            </div>
            <span className="hidden text-lg font-bold tracking-tight text-slate-900 md:inline">Scorecard StatTracker</span>
          </Link>
          {/* Desktop nav links */}
          {hasAccess && (
            <div className="hidden sm:flex items-center gap-1">
              {visibleNavLinks.map((link) => {
                const isActive = pathname.startsWith(link.href);
                const Icon = link.icon;
                return (
                  <Link key={link.href} href={link.href}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                      isActive ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                    }`}>
                    <Icon className="w-4 h-4" />{link.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          {loading ? (
            <div className="w-8 h-8 rounded-full bg-slate-200 animate-pulse" />
          ) : isGuest ? (
            <div className="flex items-center gap-2">
              <button type="button" onClick={signIn} className="btn-primary text-sm">Sign in</button>
            </div>
          ) : user ? (
            <div className="relative">
              <button
                onClick={() => {
                  setAppMenuOpen(false);
                  setMenuOpen(!menuOpen);
                }}
                className="flex items-center gap-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors"
              >
                {user.avatar_url ? (
                  <img src={user.avatar_url} alt={user.name} className="w-8 h-8 rounded-full ring-2 ring-indigo-100" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-400 to-violet-500 text-white flex items-center justify-center text-sm font-bold ring-2 ring-indigo-100">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="hidden sm:inline">{user.name.split(" ")[0]}</span>
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-50 overflow-hidden animate-fade-in">
                    <div className="px-4 py-3 border-b border-slate-100">
                      <div className="text-sm font-medium text-slate-900">{user.name}</div>
                      <div className="text-xs text-slate-400">{user.email}</div>
                    </div>
                    <Link href="/profile" onClick={() => setMenuOpen(false)}
                      className="block px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900">
                      Profile
                    </Link>
                    <button onClick={() => { logout(); setMenuOpen(false); }}
                      className="w-full text-left px-4 py-2.5 text-sm text-slate-600 hover:bg-slate-50 transition-colors">
                      Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button type="button" onClick={signIn} className="btn-primary text-sm">Sign in</button>
          )}
        </div>
      </div>

      {appMenuOpen && (
        <div className="absolute inset-x-0 top-full z-40 h-dvh bg-black/20 sm:bg-transparent" onClick={() => setAppMenuOpen(false)} />
      )}
    </nav>
  );
}
