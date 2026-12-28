import { Inter } from "@/shims/font";
import React from "react";
import Head from "@/shims/head";
import { FavoritesProvider } from "./FavoritesProvider";
import { LocalVotesProvider, VotesProvider } from "@/components/VotesProvider";
import { Header, useMenuRoutes } from "./Header";
import { Sidebar } from "./menu/Sidebar";
import { CommandPalette } from "./menu/CommandPalette";
import { SettingsDialog } from "./settings/SettingsDialog";
import { NoticeHost } from "./notices/NoticeHost";
import { SharedLinkBanner } from "./SharedLinkBanner";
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
}) => (
  <FavoritesProvider>
    <LocalVotesProvider>
      <VotesProvider>
        <div className="flex w-full">
          <SidebarMenu />
          <main
            className={`flex min-h-screen min-w-0 flex-1 flex-col items-center justify-start px-8 py-6 gap-y-2 ${inter.className}`}
          >
            <Header />
            <SharedLinkBanner />
            {title && (
              <Head>
                <title>{`${title} - TTS WebUI`}</title>
              </Head>
            )}
            {children}
          </main>
        </div>
        <SettingsDialog />
        <NoticeHost />
      </VotesProvider>
    </LocalVotesProvider>
  </FavoritesProvider>
);
