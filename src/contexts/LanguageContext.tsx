import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  APP_LANGUAGE_STORAGE_KEY,
  LANGUAGE_UI_STRINGS,
  normalizeAppLanguage,
  translateUiText,
  getPreferredAppLanguage,
  type AppLanguage,
} from '../utils/i18n';
import { CALENDAR_LANG_STORAGE_KEY } from '../utils/dailyPanchang';
import { supabase } from '../lib/supabase';

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (next: AppLanguage) => void;
  strings: (typeof LANGUAGE_UI_STRINGS)[AppLanguage];
  tr: (text: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'INPUT', 'SVG']);
const TRANSLATED_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

function shouldSkipElement(el: Element | null): boolean {
  if (!el) return true;
  let current: Element | null = el;
  while (current) {
    if (SKIP_TAGS.has(current.tagName)) return true;
    if (
      current.hasAttribute('data-no-translate') ||
      current.getAttribute('contenteditable') === 'true'
    ) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

function readInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'mr';
  try {
    const saved = window.localStorage.getItem(APP_LANGUAGE_STORAGE_KEY);
    if (saved) return normalizeAppLanguage(saved);
    const calSaved = window.localStorage.getItem(CALENDAR_LANG_STORAGE_KEY);
    if (calSaved === 'en') return 'en';
  } catch {
    // Ignore storage access errors
  }
  return 'mr';
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<AppLanguage>(readInitialLanguage);
  const languageRef = useRef<AppLanguage>(language);
  const originalTextMapRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const originalAttrMapRef = useRef<WeakMap<Element, Record<string, string>>>(new WeakMap());
  const applyingRef = useRef(false);

  languageRef.current = language;

  const applyAuthenticatedLanguage = useCallback((metadata: unknown) => {
    const normalized = getPreferredAppLanguage(metadata);
    setLanguageState(normalized);
    try {
      window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, normalized);
      window.localStorage.setItem(CALENDAR_LANG_STORAGE_KEY, normalized === 'en' ? 'en' : 'mr');
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    const supabaseClient = supabase;
    if (!supabaseClient) return;
    let active = true;

    void supabaseClient.auth.getUser().then(({ data, error }) => {
      if (!active || error || !data.user) return;
      applyAuthenticatedLanguage(data.user.user_metadata);
    }).catch(() => {
      // Keep the locally saved language if the auth lookup is temporarily unavailable.
    });

    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        applyAuthenticatedLanguage({ preferred_language: 'mr' });
      } else if (session && (event === 'SIGNED_IN' || event === 'USER_UPDATED')) {
        applyAuthenticatedLanguage(session.user.user_metadata);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [applyAuthenticatedLanguage]);

  const setLanguage = useCallback((next: AppLanguage) => {
    const normalized = normalizeAppLanguage(next);
    setLanguageState(normalized);
    try {
      window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, normalized);
      window.localStorage.setItem(CALENDAR_LANG_STORAGE_KEY, normalized === 'en' ? 'en' : 'mr');
    } catch {
      // Ignore storage access errors
    }

    const supabaseClient = supabase;
    if (supabaseClient) {
      void supabaseClient.auth.getUser().then(({ data, error }) => {
        if (error || !data.user) return;
        return supabaseClient.auth.updateUser({ data: { preferred_language: normalized } });
      }).then((result) => {
        if (result?.error) console.warn('[Language] Could not save user preference:', result.error.message);
      }).catch((error) => {
        console.warn('[Language] Could not save user preference:', error);
      });
    }
  }, []);

  const translateTextNode = useCallback((node: Text, targetLang: AppLanguage) => {
    if (!node.parentElement || shouldSkipElement(node.parentElement)) return;
    const currentVal = node.nodeValue ?? '';
    if (!currentVal.trim()) return;

    const map = originalTextMapRef.current;
    let source = map.get(node);
    if (source === undefined) {
      // Remember the initial Marathi source text when first seen
      if (targetLang === 'mr' || /[\u0900-\u097F]/.test(currentVal) || currentVal.trim() === 'Dashboard' || currentVal.trim() === 'Settings' || currentVal.trim() === 'Sign out' || currentVal.trim() === 'Sign in' || currentVal.trim() === 'Create account') {
        source = currentVal;
        map.set(node, source);
      } else {
        return;
      }
    } else if (
      targetLang === 'mr' &&
      currentVal !== source &&
      currentVal !== translateUiText(source, 'hi') &&
      currentVal !== translateUiText(source, 'en')
    ) {
      // React re-rendered a brand new Marathi string into this same Text node
      source = currentVal;
      map.set(node, source);
    }

    const desired = targetLang === 'mr' ? source : translateUiText(source, targetLang);
    if (node.nodeValue !== desired) {
      node.nodeValue = desired;
    }
  }, []);

  const translateElementAttrs = useCallback((el: Element, targetLang: AppLanguage) => {
    if (el.hasAttribute('data-no-translate') || el.closest('[data-no-translate]')) return;
    const map = originalAttrMapRef.current;
    let saved = map.get(el);

    for (const attr of TRANSLATED_ATTRS) {
      const currentVal = el.getAttribute(attr);
      if (currentVal === null) continue;
      if (!currentVal.trim()) continue;

      if (!saved) {
        saved = {};
        map.set(el, saved);
      }
      if (saved[attr] === undefined) {
        saved[attr] = currentVal;
      }
      const source = saved[attr];
      const desired = targetLang === 'mr' ? source : translateUiText(source, targetLang);
      if (currentVal !== desired) {
        el.setAttribute(attr, desired);
      }
    }
  }, []);

  const translateSubtree = useCallback(
    (root: Node, targetLang: AppLanguage) => {
      if (applyingRef.current) return;
      applyingRef.current = true;
      try {
        if (root.nodeType === Node.TEXT_NODE) {
          translateTextNode(root as Text, targetLang);
          return;
        }
        if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) {
          return;
        }

        if (root.nodeType === Node.ELEMENT_NODE) {
          translateElementAttrs(root as Element, targetLang);
        }

        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let current = walker.nextNode();
        while (current) {
          translateTextNode(current as Text, targetLang);
          current = walker.nextNode();
        }

        if ('querySelectorAll' in root) {
          const selector = TRANSLATED_ATTRS.map((a) => `[${a}]`).join(',');
          const attrEls = (root as ParentNode).querySelectorAll(selector);
          attrEls.forEach((el) => translateElementAttrs(el, targetLang));
        }
      } finally {
        applyingRef.current = false;
      }
    },
    [translateElementAttrs, translateTextNode]
  );

  // Sync <html lang> and apply translation pass on language switch (plus settle passes for lazy/async renders)
  useEffect(() => {
    document.documentElement.lang = language;
    translateSubtree(document.body, language);
    const raf = window.requestAnimationFrame(() => {
      translateSubtree(document.body, language);
    });
    const t1 = window.setTimeout(() => translateSubtree(document.body, language), 120);
    const t2 = window.setTimeout(() => translateSubtree(document.body, language), 450);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [language, translateSubtree]);

  // Observe dynamic React updates (routes, modals, tabs) so newly mounted text translates automatically
  useEffect(() => {
    const observer = new MutationObserver((mutations) => {
      if (applyingRef.current) return;
      const targetLang = languageRef.current;

      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          const node = mutation.target;
          if (node.nodeType === Node.TEXT_NODE) {
            const textNode = node as Text;
            const newVal = textNode.nodeValue ?? '';
            const map = originalTextMapRef.current;
            const known = map.get(textNode);
            if (
              known !== undefined &&
              newVal !== known &&
              newVal !== translateUiText(known, 'hi') &&
              newVal !== translateUiText(known, 'en')
            ) {
              // React updated the text node with fresh content; update source before re-translating
              map.set(textNode, newVal);
            }
            if (targetLang !== 'mr') {
              applyingRef.current = true;
              try {
                translateTextNode(textNode, targetLang);
              } finally {
                applyingRef.current = false;
              }
            }
          }
        } else if (mutation.type === 'childList') {
          if (targetLang !== 'mr') {
            mutation.addedNodes.forEach((added) => {
              translateSubtree(added, targetLang);
            });
          }
        } else if (mutation.type === 'attributes' && mutation.target.nodeType === Node.ELEMENT_NODE) {
          const el = mutation.target as Element;
          const attr = mutation.attributeName;
          if (attr && (TRANSLATED_ATTRS as readonly string[]).includes(attr)) {
            const currentVal = el.getAttribute(attr);
            const saved = originalAttrMapRef.current.get(el);
            if (
              currentVal &&
              saved?.[attr] !== undefined &&
              currentVal !== saved[attr] &&
              currentVal !== translateUiText(saved[attr], 'hi') &&
              currentVal !== translateUiText(saved[attr], 'en')
            ) {
              saved[attr] = currentVal;
            }
            if (targetLang !== 'mr') {
              applyingRef.current = true;
              try {
                translateElementAttrs(el, targetLang);
              } finally {
                applyingRef.current = false;
              }
            }
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATED_ATTRS],
    });

    return () => observer.disconnect();
  }, [translateElementAttrs, translateSubtree, translateTextNode]);

  const tr = useCallback(
    (text: string) => translateUiText(text, language),
    [language]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      strings: LANGUAGE_UI_STRINGS[language],
      tr,
    }),
    [language, setLanguage, tr]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used inside LanguageProvider.');
  }
  return ctx;
}
