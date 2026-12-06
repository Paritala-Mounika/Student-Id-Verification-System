import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `Database operation (${parsed.operationType || 'access'}) failed: ${parsed.error}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[linear-gradient(135deg,#EDEBFF_0%,#EAF1FF_50%,#FCEAF3_100%)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#D8DAFA] rounded-2xl p-8 shadow-lg">
            <div className="w-12 h-12 rounded-xl bg-[#FCEAF3] text-[#D94F91] border border-[#D94F91]/30 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#1E1B4B] mb-2">
              Portal Session Interrupted
            </h1>
            <p className="text-sm text-[#5A5680] leading-relaxed mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 text-white text-sm font-semibold rounded-xl shadow-sm transition-all cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Portal
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
