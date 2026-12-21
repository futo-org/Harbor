import { useServerDocumentContext } from 'expo-router/html';
import { Children, isValidElement, type PropsWithChildren } from 'react';
import { TWEMOJI_WEB_FONT_FILE } from '@/src/common/assets/twemojiFont';
import {
  BOOT_SKELETON_SCRIPT,
  BOOT_SKELETON_STYLE,
  BootSkeleton,
} from '@/src/common/components/layout/BootSkeleton';
import { APP_NAME } from '@/src/common/constants/constants';

const ROOT_STYLE =
  'html{overflow-y:scroll}#root{display:flex;flex-direction:column;min-height:100dvh}' +
  'html>body[data-scroll-locked]{overflow:visible!important;margin-right:0!important}' +
  '@media(hover:hover){.underlineOnHover:hover{text-decoration:underline}}';

// Declared here rather than through expo-font, whose injected @font-face has
// no font-weight range: browsers then clamp the variable font to 400 and
// synthesise bold, which Safari renders badly. Twemoji's face covers every
// weight too, so emoji are never synthesised bold; it blocks rather than
// swaps, so the platform's emoji never show first.
const FONT_STYLE = `
@font-face{font-family:NotoSans;src:url(/fonts/NotoSans.ttf);font-weight:100 900;font-style:normal;font-display:swap}
@font-face{font-family:NotoSansMono;src:url(/fonts/NotoSansMono.ttf);font-weight:100 900;font-style:normal;font-display:swap}
@font-face{font-family:Twemoji;src:url(/fonts/${TWEMOJI_WEB_FONT_FILE});font-weight:100 900;font-style:normal;font-display:block}
`;

// Switches to local icons on local builds. Deployed apps use icons defined by server.js
const ICON_SUFFIX = process.env.APP_VARIANT === 'local' ? '-local' : '';

// Any EXPO_PUBLIC_* set on the container, collected by server.js
function runtimeEnvScript(): string {
  const { __HARBOR_ENV__: runtimeEnv = {} } = globalThis as {
    __HARBOR_ENV__?: Record<string, string>;
  };
  // `<` escaped so a value can't close the script element
  const json = JSON.stringify(runtimeEnv).replace(/</g, '\\u003c');
  return `globalThis.__HARBOR_ENV__ = ${json};`;
}

export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } =
    useServerDocumentContext();
  const hasMetadataTitle = Children.toArray(headNodes).some(
    (node) => isValidElement(node) && node.type === 'title',
  );

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"
        />
        {/* Routes with `generateMetadata` bring their own */}
        {hasMetadataTitle ? null : <title>{APP_NAME}</title>}
        <link
          rel="icon"
          href={`/favicon${ICON_SUFFIX}.ico`}
          sizes="16x16 32x32 48x48"
        />
        <link
          rel="apple-touch-icon"
          href={`/apple-touch-icon${ICON_SUFFIX}.png`}
        />
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: operator-set env, escaped
          dangerouslySetInnerHTML={{ __html: runtimeEnvScript() }}
        />
        <style
          id="polycentric-root-reset"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static stylesheet, no user input
          dangerouslySetInnerHTML={{ __html: ROOT_STYLE }}
        />
        <link
          rel="preload"
          href="/fonts/NotoSans.ttf"
          as="font"
          type="font/ttf"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href={`/fonts/${TWEMOJI_WEB_FONT_FILE}`}
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <style
          id="polycentric-fonts"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static stylesheet, no user input
          dangerouslySetInnerHTML={{ __html: FONT_STYLE }}
        />
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static script, no user input
          dangerouslySetInnerHTML={{ __html: BOOT_SKELETON_SCRIPT }}
        />
        <style
          id="polycentric-boot-skeleton"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static stylesheet, no user input
          dangerouslySetInnerHTML={{ __html: BOOT_SKELETON_STYLE }}
        />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        <BootSkeleton />
        {bodyNodes}
      </body>
    </html>
  );
}
