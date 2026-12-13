import { CheckCircle2, Circle, Loader2 } from 'lucide-react';
import type { PipelineStage } from '../../types/notes';

interface ProgressStepperProps {
  stage: PipelineStage;
  detail?: string;
}

const STEPS: Array<{ id: PipelineStage; label: string }> = [
  { id: 'fetching_transcript', label: 'Fetching Transcript' },
  { id: 'sampling_frames', label: 'Sampling Best Frames' },
  { id: 'generating_notes', label: 'Generating AI Notes' },
  { id: 'ready', label: 'Ready' },
];

const STAGE_ORDER: Record<PipelineStage, number> = {
  idle: -1,
  fetching_transcript: 0,
  sampling_frames: 1,
  generating_notes: 2,
  ready: 3,
  error: -1,
};

export function ProgressStepper({ stage, detail }: ProgressStepperProps) {
  if (stage === 'idle') {
    return null;
  }

  const activeRank = STAGE_ORDER[stage];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
      <div className="grid grid-cols-4 gap-1.5">
        {STEPS.map((step, index) => {
          const isComplete = stage === 'ready' || (activeRank > index && stage !== 'error');
          const isActive = activeRank === index && stage !== 'ready' && stage !== 'error';

          return (
            <div key={step.id} className="flex flex-col items-center text-center gap-1">
              <div className="flex items-center justify-center">
                {isComplete ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : isActive ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                ) : (
                  <Circle className="h-4 w-4 text-slate-300" />
                )}
              </div>
              <span
                className={`text-[10px] leading-tight font-medium ${
                  isComplete
                    ? 'text-emerald-700'
                    : isActive
                    ? 'text-indigo-700'
                    : 'text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
      {detail && (
        <p className="mt-2 border-t border-slate-100 pt-1.5 text-center text-[11px] text-slate-600">
          {detail}
        </p>
      )}
    </div>
  );
}
