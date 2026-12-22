import userEvent from "@testing-library/user-event";

import { act, renderWithProviders, screen } from "__support__/ui";
import * as embeddingConfig from "metabase/embedding/config";
import { useMantineTheme } from "metabase/ui";
import { useColorScheme } from "metabase/ui/components/theme/ColorSchemeProvider";
import MetabaseSettings from "metabase/utils/settings";

import { AppThemeProvider } from "./AppThemeProvider";

type SetupOpts = {
  href: string;
  isPublicEmbedding?: boolean;
};

function PublicHeading() {
  const theme = useMantineTheme();
  return (
    <h1 style={{ color: theme.fn.themeColor("text-primary") }}>
      Public content
    </h1>
  );
}

function ToggleColorSchemeButton() {
  const { toggleColorScheme } = useColorScheme();
  return <button onClick={toggleColorScheme}>Toggle</button>;
}

function setup({ href, isPublicEmbedding = true }: SetupOpts) {
  jest
    .spyOn(embeddingConfig, "isPublicEmbedding")
    .mockReturnValue(isPublicEmbedding);
  window.history.replaceState({}, "", href);

  renderWithProviders(
    <AppThemeProvider>
      <PublicHeading />
      <ToggleColorSchemeButton />
    </AppThemeProvider>,
  );
}

const DARK_TEXT_COLOR = "rgba(255, 255, 255, 0.95)";

function getHeading() {
  return screen.getByRole("heading", { name: "Public content" });
}

describe("AppThemeProvider", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    window.localStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  describe("#theme hash parameter on public links", () => {
    it.each([
      "/public/dashboard/00000000-0000-4000-8000-000000000000",
      "/public/question/00000000-0000-4000-8000-000000000000",
    ])(
      "should use the dark color scheme for #theme=dark on %s (metabase#65731)",
      (path) => {
        setup({ href: `${path}#theme=dark` });

        expect(getHeading()).toHaveStyle({ color: DARK_TEXT_COLOR });
      },
    );

    it("should use the light color scheme for #theme=light", () => {
      setup({
        href: "/public/dashboard/00000000-0000-4000-8000-000000000000#theme=light",
      });

      expect(getHeading()).not.toHaveStyle({ color: DARK_TEXT_COLOR });
    });

    it("should ignore #theme=dark outside of public and static embeds", () => {
      setup({ href: "/dashboard/1#theme=dark", isPublicEmbedding: false });

      expect(getHeading()).not.toHaveStyle({ color: DARK_TEXT_COLOR });
    });
  });

  describe("light/dark toggle on public links without #theme", () => {
    const PUBLIC_DASHBOARD =
      "/public/dashboard/00000000-0000-4000-8000-000000000000";

    it("should start light", () => {
      setup({ href: PUBLIC_DASHBOARD });

      expect(getHeading()).not.toHaveStyle({ color: DARK_TEXT_COLOR });
    });

    it("should switch to dark and keep the choice in the browser", async () => {
      setup({ href: PUBLIC_DASHBOARD });

      await userEvent.click(screen.getByRole("button", { name: "Toggle" }));

      expect(getHeading()).toHaveStyle({ color: DARK_TEXT_COLOR });
      expect(
        window.localStorage.getItem("metabase-public-color-scheme"),
      ).toMatch(/^(dark|auto)$/);
    });

    it("should ignore the color scheme of a user signed in on the same browser", () => {
      jest.useFakeTimers();
      window.localStorage.setItem("metabase-public-color-scheme", "light");
      setup({ href: PUBLIC_DASHBOARD });

      act(() => {
        MetabaseSettings.set("color-scheme", "dark");
        jest.runAllTimers();
      });

      expect(getHeading()).not.toHaveStyle({ color: DARK_TEXT_COLOR });
      jest.useRealTimers();
    });

    it("should start with the choice kept in the browser", () => {
      window.localStorage.setItem("metabase-public-color-scheme", "dark");
      setup({ href: PUBLIC_DASHBOARD });

      expect(getHeading()).toHaveStyle({ color: DARK_TEXT_COLOR });
    });
  });
});
