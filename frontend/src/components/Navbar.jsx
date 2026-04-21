import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { LogOut, Compass, Plus, Trophy } from "lucide-react";
import BadgesModal from "@/components/BadgesModal";

export default function Navbar() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [badgesOpen, setBadgesOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 glass-nav" data-testid="app-navbar">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
        <Link to="/dashboard" className="flex items-center gap-2" data-testid="nav-home-link">
          <div className="w-8 h-8 rounded-full bg-[var(--terracotta)] text-white flex items-center justify-center">
            <Compass size={16} />
          </div>
          <span className="font-display text-xl tracking-tight">Voyager</span>
        </Link>
        <div className="flex items-center gap-2">
          {user && (
            <button
              onClick={() => setBadgesOpen(true)}
              className="h-9 w-9 rounded-full border border-border bg-card hover:bg-secondary flex items-center justify-center transition"
              title="Trofei"
              data-testid="nav-badges-btn"
            >
              <Trophy size={15} className="text-[var(--terracotta)]" />
            </button>
          )}
          <Button
            onClick={() => nav("/trip/new")}
            className="rounded-full bg-[var(--terracotta)] hover:bg-[#C46B4D] text-white"
            data-testid="nav-new-trip-btn"
          >
            <Plus size={16} className="mr-1" /> Nuovo viaggio
          </Button>
          {user && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 rounded-full pl-2 pr-3 py-1 border border-border bg-card hover:bg-secondary transition" data-testid="nav-user-btn">
                  {user.picture ? (
                    <img src={user.picture} alt={user.name} className="w-7 h-7 rounded-full" />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center text-xs">{user.name?.[0]}</div>
                  )}
                  <span className="text-sm hidden sm:inline">{user.name?.split(" ")[0]}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <div className="px-3 py-2 text-sm">
                  <div className="font-medium">{user.name}</div>
                  <div className="text-xs text-muted-foreground">{user.email}</div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => nav("/trofei")} data-testid="nav-trophies-page-btn">
                  <Trophy size={14} className="mr-2" /> La mia vetrina
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setBadgesOpen(true)} data-testid="nav-badges-menu">
                  <Trophy size={14} className="mr-2" /> Anteprima trofei
                </DropdownMenuItem>
                <DropdownMenuItem onClick={async () => { await logout(); nav("/login"); }} data-testid="nav-logout-btn">
                  <LogOut size={14} className="mr-2" /> Esci
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      <BadgesModal open={badgesOpen} onClose={() => setBadgesOpen(false)} />
    </header>
  );
}
