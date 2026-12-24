import {
  type PolycentricActor,
  type PolycentricClient,
  v2,
} from '@polycentric/react-native-sdk';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { processAndUploadImage } from '@/src/common/lib/images/processAndUploadImage';
import { ATTACHMENT_IMAGE_OPTIONS } from '@/src/common/lib/images/useImageAttachments';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { proxiedImageUrls } from '@/src/common/lib/polycentric-hooks/media';
import { useLinkPreviews } from '@/src/common/link-previews/provider';
import { parseTextLinks } from '@/src/common/util/parseTextLinks';

/** How long posting waits for thumbnails, counted from the tap on Post. */
const THUMBNAILS_POST_WAIT_MS = 2000;

/** Servers don't store a post whose link has a longer image URL. */
const MAX_IMAGE_URL_BYTES = 1000;

type PreparedLink = {
  link: v2.Link;
  /** Never rejects; undefined when there's no image or it can't be prepared. */
  thumbnails: Promise<v2.ImageSet | undefined>;
};

type LinkPreparation = {
  url: string;
  preparedLink: Promise<PreparedLink | null>;
  /** Keeps thumbnails from being started or shown; a running upload finishes. */
  thumbnailsCancelled: boolean;
};

export type UseLinkPreviewResult = {
  /** The resolved preview to render, or null when there's nothing to show. */
  linkPreview: v2.Link | null;
  /** True while the target url is being unfurled by the server. */
  linkPreviewLoading: boolean;
  /** X button on the card: drop the current preview and keep it gone. */
  handleRemove: () => void;
  /** Clear all preview state back to a fresh-draft slate. */
  reset: () => void;
  /** Resolve the Link to embed in the signed post (best-effort). */
  resolveLinkForPost: () => Promise<v2.Link | null>;
};

/**
 * The composer's live link-preview state machine, extracted from
 * `useComposer`. Owns everything about spotting a newly typed url, unfurling
 * it via the server, and reusing that resolved Link at post time.
 *
 * The card previews `previewUrl`, which is only ever set by `settlePreviewUrl`
 * spotting a newly typed link, and cleared by `handleRemove` (the X button) or
 * the link leaving the draft — so a removed preview stays removed until the
 * user types another url.
 */
export function useLinkPreview(text: string): UseLinkPreviewResult {
  const { client, actor } = usePolycentric();
  const { enabled } = useLinkPreviews();

  const [linkPreview, setLinkPreview] = useState<v2.Link | null>(null);
  const [linkPreviewLoading, setLinkPreviewLoading] = useState(false);
  const [previewUrl, setPreviewUrlState] = useState<string | null>(null);
  // Mirror of `previewUrl` so `settlePreviewUrl` can read and return the
  // target synchronously (the post path can't wait for a re-render).
  const previewUrlRef = useRef<string | null>(null);
  const setPreviewUrl = useCallback((url: string | null) => {
    previewUrlRef.current = url;
    setPreviewUrlState(url);
  }, []);

  // Every url in the draft, in order, duplicates kept.
  const textLinks = useMemo(
    () =>
      parseTextLinks(text)
        .filter((s) => s.type === 'link')
        .map((s) => s.url),
    [text],
  );

  // The draft's urls as of the last settle (or preview removal): the baseline
  // the next settle diffs against to spot newly typed links.
  const settledLinksRef = useRef<string[]>([]);

  // Diff the draft's urls against the baseline; a url the baseline doesn't
  // account for was just typed — an appended link, an old link edited into a
  // new spelling, or a deleted link retyped — and becomes the preview target
  // if and only if there is no target already. Runs post-debounce (and at
  // post time), so intermediate spellings never enter the baseline.
  const settlePreviewUrl = useCallback((): string | null => {
    // Multiset diff: each current url consumes one baseline occurrence, so a
    // duplicate of an existing link still counts as new.
    const remaining = new Map<string, number>();
    for (const url of settledLinksRef.current) {
      remaining.set(url, (remaining.get(url) ?? 0) + 1);
    }
    let typedUrl: string | null = null;
    for (const url of textLinks) {
      const count = remaining.get(url) ?? 0;
      if (count === 0) typedUrl = typedUrl ?? url;
      else remaining.set(url, count - 1);
    }
    settledLinksRef.current = textLinks;
    if (!previewUrlRef.current && typedUrl) setPreviewUrl(typedUrl);
    return previewUrlRef.current;
  }, [textLinks, setPreviewUrl]);

  // Debounce the settle so we don't adopt every intermediate url while the
  // user is still typing it. The previewed link leaving the draft clears the
  // card immediately, though — a deleted link shouldn't keep its preview.
  useEffect(() => {
    if (previewUrlRef.current && !textLinks.includes(previewUrlRef.current)) {
      setPreviewUrl(null);
      setLinkPreview(null);
      setLinkPreviewLoading(false);
    }
    const handle = setTimeout(settlePreviewUrl, 1000);
    return () => clearTimeout(handle);
  }, [textLinks, settlePreviewUrl, setPreviewUrl]);

  // The target's preparation, shared by the card and the post path so posting
  // right after typing a url doesn't process its image twice.
  const preparationRef = useRef<LinkPreparation | null>(null);

  const prepareTargetLink = useCallback(
    (url: string): LinkPreparation => {
      if (preparationRef.current?.url === url) return preparationRef.current;

      const preparation: LinkPreparation = {
        url,
        preparedLink: prepareLink(
          client,
          actor,
          url,
          () => preparation.thumbnailsCancelled,
        ),
        thumbnailsCancelled: false,
      };

      preparationRef.current = preparation;

      return preparation;
    },
    [client, actor],
  );

  // Unfurl the target via the server. No extra debounce: targets only change
  // on settle, which is already debounced.
  useEffect(() => {
    if (!previewUrl || !enabled) {
      setLinkPreview(null);
      setLinkPreviewLoading(false);
      return;
    }

    let cancelled = false;

    setLinkPreviewLoading(true);

    const preparation = prepareTargetLink(previewUrl);

    void preparation.preparedLink.then(async (preparedLink) => {
      if (cancelled) return;

      setLinkPreview(preparedLink?.link ?? null);
      setLinkPreviewLoading(false);

      if (!preparedLink) {
        // Let the post path try again.
        preparationRef.current = null;
        return;
      }

      const thumbnails = await preparedLink.thumbnails;
      if (preparation.thumbnailsCancelled || !thumbnails) return;

      setLinkPreview({ ...preparedLink.link, thumbnails });
    });

    return () => {
      cancelled = true;
      preparation.thumbnailsCancelled = true;
      preparationRef.current = null;
    };
  }, [previewUrl, prepareTargetLink, enabled]);

  // Start the next draft with a clean preview slate: no target, and an empty
  // baseline so its first link diffs as new.
  const reset = useCallback(() => {
    settledLinksRef.current = [];
    setPreviewUrl(null);
    setLinkPreview(null);
    setLinkPreviewLoading(false);
  }, [setPreviewUrl]);

  // X button on the link preview (loading or resolved): clear the target and
  // fold the draft's current links into the baseline, so they can never diff
  // as new again — only typing another url brings a preview back.
  const handleRemove = useCallback(() => {
    settledLinksRef.current = textLinks;
    setPreviewUrl(null);
    setLinkPreview(null);
    setLinkPreviewLoading(false);
  }, [textLinks, setPreviewUrl]);

  // Resolve the Link to embed in the signed post. Settle now so a url typed
  // within the debounce window still gets its preview (and a removed preview
  // stays removed — its links are already baselined, so the diff yields
  // nothing). Best-effort - null yields no card.
  const resolveLinkForPost = useCallback(async (): Promise<v2.Link | null> => {
    if (!enabled) return null;

    const targetUrl = settlePreviewUrl();
    if (!targetUrl) return null;

    const preparation = prepareTargetLink(targetUrl);
    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<undefined>((resolve) => {
      deadlineTimer = setTimeout(() => {
        preparation.thumbnailsCancelled = true;
        resolve(undefined);
      }, THUMBNAILS_POST_WAIT_MS);
    });

    try {
      const preparedLink = await preparation.preparedLink;
      if (!preparedLink) return null;

      const thumbnails = await Promise.race([
        preparedLink.thumbnails,
        deadline,
      ]);

      return { ...preparedLink.link, thumbnails };
    } finally {
      clearTimeout(deadlineTimer);
    }
  }, [enabled, settlePreviewUrl, prepareTargetLink]);

  return {
    linkPreview,
    linkPreviewLoading,
    handleRemove,
    reset,
    resolveLinkForPost,
  };
}

/** Unfurl `url` via the server and start preparing its thumbnails. */
async function prepareLink(
  client: PolycentricClient,
  actor: PolycentricActor | null,
  url: string,
  areThumbnailsCancelled: () => boolean,
): Promise<PreparedLink | null> {
  const info = await client.urlInfo(url, client.resolveServersFor(actor));
  // The title is required, if we can't extract that we don't use the link
  // preview.
  if (!info?.title) return null;

  const { image } = info;
  const imageFits =
    !!image && new TextEncoder().encode(image).length <= MAX_IMAGE_URL_BYTES;

  return {
    // The endpoint returns metadata only; attach the URL we requested.
    link: v2.Link.create({
      ...info,
      image: imageFits ? image : undefined,
      url,
    }),
    thumbnails:
      image && actor && !areThumbnailsCancelled()
        ? processAndUploadImage(
            actor,
            proxiedImageUrls({ client, actor }, image)[0],
            ATTACHMENT_IMAGE_OPTIONS,
          ).catch(() => undefined)
        : Promise.resolve(undefined),
  };
}
