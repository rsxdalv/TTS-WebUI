import { Inter } from "@/shims/font";
import React from "react";
import Head from "@/shims/head";
import { FavoritesProvider } from "./FavoritesProvider";
import { LocalVotesProvider, VotesProvider } from "@/components/VotesProvider";
import { Header, useMenuRoutes } from "./Header";
import { Sidebar } from "./menu/menus";
import { CommandPalette } from "./menu/CommandPalette";
import { SettingsDialog } from "./settings/SettingsDialog";
import { useMenuStyle } from "./menu/menuStyle";
export const inter = Inter({ subsets: ["latin"] });

const SidebarMenu = () => {
  const { routes } = useMenuRoutes();
  return (
    <>
      <Sidebar routes={routes} />
      <CommandPalette routes={routes} />
    </>
  );
};

export const Template = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) => {
  const sidebar = useMenuStyle() === "sidebar";
  const main = (
    <main
      className={`flex min-h-screen flex-col items-center justify-start px-8 py-6 gap-y-2 ${
        sidebar ? "min-w-0 flex-1 " : ""
      }${inter.className}`}
    >
      <Header />
      {title && (
        <Head>
          <title>{`${title} - TTS WebUI`}</title>
        </Head>
      )}
      {children}
    </main>
  );
  return (
    <FavoritesProvider>
      <LocalVotesProvider>
        <VotesProvider>
          {sidebar ? (
            <div className="flex w-full">
              <SidebarMenu />
              {main}
            </div>
          ) : (
            main
          )}
          {/* Mounted for every layout, so it stays open while another layout is chosen in it. */}
          <SettingsDialog />
        </VotesProvider>
      </LocalVotesProvider>
    </FavoritesProvider>
  );
};
