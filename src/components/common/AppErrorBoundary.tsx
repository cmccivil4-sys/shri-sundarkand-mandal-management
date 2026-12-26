import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { MandalLogo } from './BrandAssets';
import { isDynamicImportError, clearLazyReloadGuard } from '../../utils/lazyWithRetry';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  isChunkError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    isChunkError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      isChunkError: isDynamicImportError(error),
      errorMessage: error?.message || '',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AppErrorBoundary]', error, info.componentStack);
  }

  private handleReload = (): void => {
    clearLazyReloadGuard();
    window.location.reload();
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen devotional-parchment-bg flex items-center justify-center p-4">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-[#E8CC84]/80 bg-[#FFFDF8] p-7 text-center shadow-lg space-y-4"
        >
          <div className="flex justify-center">
            <MandalLogo size="lg" />
          </div>
          <div className="flex items-center justify-center gap-2 text-maroon">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h1 className="text-lg font-bold">
              {this.state.isChunkError ? 'अ‍ॅप अद्यतनित झाले आहे' : 'पृष्ठ लोड करताना अडचण आली'}
            </h1>
          </div>
          <p className="text-sm text-[#5C4030] leading-relaxed">
            {this.state.isChunkError
              ? 'नवीन आवृत्ती किंवा नेटवर्क बदलामुळे आवश्यक फाइल लोड होऊ शकली नाही. कृपया पृष्ठ पुन्हा लोड करा.'
              : 'तात्पुरत्या तांत्रिक अडचणीमुळे हा भाग उघडता आला नाही. कृपया पृष्ठ पुन्हा लोड करून प्रयत्न करा.'}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="devotional-cta-btn inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            पृष्ठ पुन्हा लोड करा
          </button>
        </div>
      </div>
    );
  }
}
