import { useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Sparkles } from 'lucide-react';
import { AVAILABLE_MODELS } from '../../core/storage';
import type { ExtensionSettings, GeminiModelId } from '../../types/notes';

interface SettingsViewProps {
  settings: ExtensionSettings;
  onSave: (next: ExtensionSettings) => Promise<void>;
}

export function SettingsView({ settings, onSave }: SettingsViewProps) {
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [model, setModel] = useState<GeminiModelId>(settings.model);
  const [showKey, setShowKey] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onSave({ apiKey: apiKey.trim(), model });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">Gemini API Key</h2>
        </div>
        <p className="text-xs text-slate-500">
          Stored locally in your browser via <code className="rounded bg-slate-100 px-1 py-0.5">chrome.storage.local</code> and sent directly to the Gemini API.
        </p>
        <div className="relative">
          <input
            type={showKey ? 'text' : 'password'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="AIza..."
            className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pl-3 pr-10 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowKey((prev) => !prev)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            aria-label={showKey ? 'Hide API key' : 'Show API key'}
          >
            {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">Gemini Vision Model</h2>
        </div>
        <div className="space-y-2">
          {AVAILABLE_MODELS.map((item) => {
            const active = model === item.id;
            return (
              <label
                key={item.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="gemini-model"
                  value={item.id}
                  checked={active}
                  onChange={() => setModel(item.id)}
                  className="mt-0.5 accent-indigo-600"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-500">{item.description}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
      >
        {saved ? (
          <>
            <Check className="h-4 w-4" />
            Settings Saved
          </>
        ) : (
          'Save Settings'
        )}
      </button>
    </form>
  );
}
