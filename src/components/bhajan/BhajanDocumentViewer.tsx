import React, { useEffect, useState } from 'react';
import JSZip from 'jszip';
import type { BhajanDocument } from '../../utils/bhajan';
import { bhajanCollectionService } from '../../services/bhajanCollectionService';

type ViewerState =
  | { status: 'loading' }
  | { status: 'pdf'; url: string }
  | { status: 'text'; text: string }
  | { status: 'unsupported' }
  | { status: 'error'; message: string };

interface Props {
  document: BhajanDocument;
}

async function readDocxText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('दस्तऐवज मिळवता आला नाही.');
  const archive = await JSZip.loadAsync(await response.arrayBuffer());
  const xmlFile = archive.file('word/document.xml');
  if (!xmlFile) throw new Error('Word दस्तऐवजातील मजकूर सापडला नाही.');
  const xml = await xmlFile.async('text');
  const parsed = new DOMParser().parseFromString(xml, 'application/xml');
  if (parsed.querySelector('parsererror')) throw new Error('Word दस्तऐवज वाचता आला नाही.');
  const namespace = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const paragraphs = Array.from(parsed.getElementsByTagNameNS(namespace, 'p'));
  const lines = paragraphs.map((paragraph) =>
    Array.from(paragraph.getElementsByTagNameNS(namespace, 't'))
      .map((node) => node.textContent ?? '')
      .join('')
  );
  return lines.join('\n').trim();
}

export const BhajanDocumentViewer: React.FC<Props> = ({ document }) => {
  const [state, setState] = useState<ViewerState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    void (async () => {
      try {
        const access = await bhajanCollectionService.getViewUrl(document.id);
        if (cancelled) return;
        if (document.fileType === 'PDF') {
          setState({ status: 'pdf', url: access.url });
          return;
        }
        if (document.fileType === 'DOCX') {
          const text = await readDocxText(access.url);
          if (!cancelled) setState({ status: 'text', text });
          return;
        }
        setState({ status: 'unsupported' });
      } catch (error) {
        if (!cancelled) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'दस्तऐवज उघडता आला नाही.',
          });
        }
      }
    })();
    return () => { cancelled = true; };
  }, [document.id, document.fileType]);

  if (state.status === 'loading') {
    return <p role="status" className="rounded-lg bg-cream p-4 text-sm text-stone-600">पूर्ण दस्तऐवज सुरक्षितपणे उघडत आहे…</p>;
  }
  if (state.status === 'error') {
    return <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{state.message}</p>;
  }
  if (state.status === 'unsupported') {
    return <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">जुनी DOC फाइल ब्राउझरमध्ये थेट वाचता येत नाही. कृपया Admin / Co-Admin कडून ती PDF किंवा DOCX स्वरूपात रूपांतरित करून पुन्हा अपलोड करून घ्या.</p>;
  }
  if (state.status === 'pdf') {
    return <iframe
      title={document.title}
      src={`${state.url}#toolbar=0&navpanes=0`}
      className="h-[70vh] min-h-[420px] w-full rounded-lg border border-gold-light bg-white"
      referrerPolicy="no-referrer"
    />;
  }
  if (!state.text) {
    return <p className="rounded-lg bg-cream p-4 text-sm text-stone-600">या Word दस्तऐवजात वाचण्यायोग्य मजकूर उपलब्ध नाही.</p>;
  }
  return <article className="max-h-[70vh] overflow-y-auto whitespace-pre-wrap rounded-lg border border-gold-light bg-white p-5 text-base leading-8 text-stone-800">{state.text}</article>;
};
