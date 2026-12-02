import React, { useRef, useState } from 'react';
import { PiSpinner } from 'react-icons/pi';
import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { useCustomTTSStore } from '@/store/customTTSStore';
import {
  isMiMoService,
  isMiMoVoiceClone,
  isMiMoVoiceDesign,
  MIMO_TTS_MODEL,
  MIMO_VOICE_CLONE_MODEL,
  MIMO_VOICE_DESIGN_MODEL,
  OpenAICompatibleSpeechProvider,
  speechEndpoint,
  splitVoiceEntries,
} from '@/services/tts/providers/openaiCompatible';
import type { CustomTTSService } from '@/types/customTTS';
import {
  BoxedList,
  SettingLabel,
  SettingsRow,
  SettingsSelect,
  SettingsSwitchRow,
} from './primitives';
import SubPageHeader from './SubPageHeader';

const BASE_URL_PRESETS = [
  'https://api.openai.com/v1',
  'https://api.xiaomimimo.com/v1',
  'https://api.siliconflow.cn/v1',
  'http://127.0.0.1:8880/v1',
];

const MODEL_PRESETS = [
  'gpt-4o-mini-tts',
  'tts-1',
  'tts-1-hd',
  'kokoro',
  MIMO_TTS_MODEL,
  MIMO_VOICE_DESIGN_MODEL,
  MIMO_VOICE_CLONE_MODEL,
];

const MIMO_MODELS = [
  { id: MIMO_TTS_MODEL, label: 'Preset Voices (mimo-v2.5-tts)' },
  { id: MIMO_VOICE_DESIGN_MODEL, label: 'Voice Design (mimo-v2.5-tts-voicedesign)' },
  { id: MIMO_VOICE_CLONE_MODEL, label: 'Voice Clone (mimo-v2.5-tts-voiceclone)' },
];

const SERVICE_PRESETS: Array<{
  label: string;
  patch: Partial<Omit<CustomTTSService, 'id' | 'addedAt' | 'updatedAt'>>;
}> = [
  {
    label: 'Xiaomi MiMo',
    patch: {
      name: 'Xiaomi MiMo',
      baseUrl: 'https://api.xiaomimimo.com/v1',
      model: MIMO_TTS_MODEL,
      responseFormat: 'mp3',
      voices: '',
    },
  },
  {
    label: 'OpenAI',
    patch: {
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini-tts',
      responseFormat: 'mp3',
    },
  },
  {
    label: 'SiliconFlow',
    patch: {
      name: 'SiliconFlow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'FunAudioLLM/CosyVoice2-0.5B',
      responseFormat: 'mp3',
    },
  },
  {
    label: 'Kokoro',
    patch: {
      name: 'Kokoro',
      baseUrl: 'http://127.0.0.1:8880/v1',
      model: 'kokoro',
      responseFormat: 'mp3',
    },
  },
];

const MAX_CLONE_DATA_URI_CHARS = 10 * 1024 * 1024;

type Draft = Omit<CustomTTSService, 'id' | 'addedAt' | 'updatedAt'>;

const Field: React.FC<{ id: string; label: string; children: React.ReactNode }> = ({
  id,
  label,
  children,
}) => (
  <div className='flex flex-col gap-2 py-3 pe-4'>
    <SettingLabel as='label' htmlFor={id}>
      {label}
    </SettingLabel>
    {children}
  </div>
);

interface CustomTTSServiceEditorProps {
  service?: CustomTTSService;
  initialDraft?: Partial<Draft>;
  onBack: () => void;
}

const CustomTTSServiceEditor: React.FC<CustomTTSServiceEditorProps> = ({
  service,
  initialDraft,
  onBack,
}) => {
  const _ = useTranslation();
  const { envConfig } = useEnv();
  const [draft, setDraft] = useState<Draft>(
    service ?? {
      name: '',
      baseUrl: BASE_URL_PRESETS[0]!,
      model: MODEL_PRESETS[0]!,
      ...initialDraft,
    },
  );
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [voiceCount, setVoiceCount] = useState<number | null>(null);
  const cloneInputRef = useRef<HTMLInputElement>(null);

  const isMiMo = isMiMoService(draft);
  const isVoiceDesign = isMiMoVoiceDesign(draft);
  const isVoiceClone = isMiMoVoiceClone(draft);
  const hasCloneSample = splitVoiceEntries(draft.voices).some((entry) => entry.startsWith('data:'));

  const canSave =
    !!draft.name.trim() &&
    !!draft.baseUrl.trim() &&
    !!draft.model.trim() &&
    (!isVoiceDesign || !!draft.instructions?.trim()) &&
    (!isVoiceClone || hasCloneSample);

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError('');
    setVoiceCount(null);
  };

  const cleaned = (): Draft => ({
    ...draft,
    name: draft.name.trim(),
    baseUrl: draft.baseUrl.trim(),
    model: draft.model.trim(),
    instructions: draft.instructions?.trim() || undefined,
    // A cleared list stays '' rather than undefined, so it syncs.
    voices: draft.voices?.trim(),
  });

  const handleCloneFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    const mime =
      file.type === 'audio/wav' || file.type === 'audio/x-wav' || ext === 'wav'
        ? 'audio/wav'
        : file.type === 'audio/mpeg' || file.type === 'audio/mp3' || ext === 'mp3'
          ? 'audio/mpeg'
          : null;
    if (!mime) {
      setError(_('MiMo Voice Clone only supports .mp3 and .wav audio files.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64Part = result.split(',')[1] ?? '';
      if (!base64Part) {
        setError(_('Failed to read audio sample.'));
        return;
      }
      const dataUri = `data:${mime};base64,${base64Part}`;
      if (dataUri.length > MAX_CLONE_DATA_URI_CHARS) {
        setError(_('Encoded audio sample exceeds MiMo 10 MB limit.'));
        return;
      }
      update({ voices: dataUri });
    };
    reader.onerror = () => setError(_('Failed to read audio sample.'));
    reader.readAsDataURL(file);
  };

  // Lists the service's voices and speaks a short sample with the first one,
  // straight from this device.
  const handleTest = async () => {
    setTesting(true);
    setError('');
    setVoiceCount(null);
    const test: CustomTTSService = { ...cleaned(), id: 'test', addedAt: 0, updatedAt: 0 };
    try {
      const provider = new OpenAICompatibleSpeechProvider(
        () => [test],
        async () => true,
      );
      const voices = await provider.getAllVoices();
      if (!voices.length) {
        throw new Error(_('No voices available. Please check your model and sample settings.'));
      }
      const { audio } = await provider.synthesize(
        {
          lang: 'en',
          text: _('Hello! This is how this voice sounds.'),
          voice: voices[0]!.id,
          pitch: 1,
        },
        new AbortController().signal,
      );
      setVoiceCount(voices.length);
      const isWav = new TextDecoder().decode(audio.slice(0, 4)) === 'RIFF';
      const url = URL.createObjectURL(
        new Blob([audio], { type: isWav ? 'audio/wav' : 'audio/mpeg' }),
      );
      const player = new Audio(url);
      player.onended = () => URL.revokeObjectURL(url);
      await player.play();
    } catch (err) {
      // The URL it tried, so a wrong base URL is easy to spot.
      const message = err instanceof Error ? err.message : String(err);
      setError(`${message}\n${speechEndpoint(test)}`);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    const store = useCustomTTSStore.getState();
    if (service) store.updateService(service.id, cleaned());
    else store.addService(cleaned());
    void store.saveCustomTTSServices(envConfig);
    onBack();
  };

  const handleDelete = () => {
    if (!service) return;
    const store = useCustomTTSStore.getState();
    store.removeService(service.id);
    void store.saveCustomTTSServices(envConfig);
    onBack();
  };

  const inputClass = 'input input-sm eink-bordered w-full';

  return (
    <div className='my-4 w-full space-y-6'>
      <SubPageHeader
        parentLabel={_('Custom TTS Services')}
        currentLabel={service ? service.name : _('Add TTS Service')}
        description={_(
          'Use your own API key with an OpenAI-compatible speech service or Xiaomi MiMo TTS. Requests go directly from this device to the service.',
        )}
        onBack={onBack}
      />

      {!service && (
        <div className='flex flex-wrap gap-2 px-1'>
          {SERVICE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type='button'
              className='btn btn-ghost btn-xs eink-bordered'
              onClick={() => update(preset.patch)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      <BoxedList>
        <Field id='tts-name' label={_('Name')}>
          <input
            id='tts-name'
            type='text'
            className={inputClass}
            value={draft.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder='OpenAI'
          />
        </Field>
        <Field id='tts-base-url' label={_('Base URL')}>
          <input
            id='tts-base-url'
            type='text'
            className={inputClass}
            value={draft.baseUrl}
            onChange={(e) => update({ baseUrl: e.target.value })}
            list='custom-tts-base-urls'
            placeholder={BASE_URL_PRESETS[0]}
          />
          <datalist id='custom-tts-base-urls'>
            {BASE_URL_PRESETS.map((url) => (
              <option key={url} value={url} />
            ))}
          </datalist>
        </Field>
        <Field id='tts-api-key' label={_('API Key')}>
          <input
            id='tts-api-key'
            type='password'
            className={inputClass}
            value={draft.apiKey ?? ''}
            // A cleared key stays '' rather than undefined: it syncs, so
            // other devices drop it too.
            onChange={(e) => update({ apiKey: e.target.value })}
            placeholder={_('Optional for local servers')}
            autoComplete='off'
          />
        </Field>
        <Field id='tts-model' label={_('Model')}>
          <input
            id='tts-model'
            type='text'
            className={inputClass}
            value={draft.model}
            onChange={(e) => update({ model: e.target.value })}
            list='custom-tts-models'
            placeholder={MODEL_PRESETS[0]}
          />
          <datalist id='custom-tts-models'>
            {MODEL_PRESETS.map((model) => (
              <option key={model} value={model} />
            ))}
          </datalist>
          {isMiMo && (
            <div className='flex flex-wrap gap-1.5 pt-1'>
              {MIMO_MODELS.map((m) => (
                <button
                  key={m.id}
                  type='button'
                  className={`btn btn-xs ${
                    draft.model === m.id ? 'btn-contrast' : 'btn-ghost eink-bordered'
                  }`}
                  onClick={() => update({ model: m.id })}
                >
                  {m.id}
                </button>
              ))}
            </div>
          )}
        </Field>
        {isVoiceClone ? (
          <Field id='tts-clone-sample' label={_('Voice Sample (MP3 / WAV)')}>
            <div className='flex flex-wrap items-center gap-2'>
              <input
                ref={cloneInputRef}
                id='tts-clone-sample'
                type='file'
                accept='.mp3,.wav,audio/mpeg,audio/wav'
                className='hidden'
                onChange={handleCloneFileChange}
              />
              <button
                type='button'
                className='btn btn-ghost btn-sm eink-bordered'
                onClick={() => cloneInputRef.current?.click()}
              >
                {hasCloneSample ? _('Replace Audio Sample') : _('Upload Audio Sample')}
              </button>
              {hasCloneSample && (
                <>
                  <span className='text-success text-xs'>
                    {_('Sample ready ({{kb}} KB)', {
                      kb: Math.round((draft.voices?.length ?? 0) / 1024),
                    })}
                  </span>
                  <button
                    type='button'
                    className='btn btn-ghost btn-xs text-error'
                    onClick={() => update({ voices: '' })}
                  >
                    {_('Clear')}
                  </button>
                </>
              )}
            </div>
          </Field>
        ) : (
          !isVoiceDesign && (
            <Field id='tts-voices' label={_('Voices')}>
              <input
                id='tts-voices'
                type='text'
                className={inputClass}
                value={draft.voices ?? ''}
                onChange={(e) => update({ voices: e.target.value })}
                placeholder={
                  isMiMo
                    ? _(
                        'Leave empty for MiMo presets (冰糖, 茉莉, 苏打, 白桦, Mia, Chloe, Milo, Dean, mimo_default)',
                      )
                    : 'Kore, Puck, Zephyr'
                }
              />
            </Field>
          )
        )}
        <Field
          id='tts-instructions'
          label={isVoiceDesign ? _('Voice Design Prompt (Required)') : _('Instructions')}
        >
          <textarea
            id='tts-instructions'
            className='textarea textarea-sm eink-bordered w-full'
            rows={3}
            value={draft.instructions ?? ''}
            onChange={(e) => update({ instructions: e.target.value })}
            placeholder={
              isVoiceDesign
                ? _(
                    'Required: describe age, gender, timbre, tone and pace (e.g. Warm young female narrator)',
                  )
                : isMiMo
                  ? _('Optional: natural language style or director prompt for MiMo')
                  : _('Optional, for models that accept a speaking style')
            }
          />
        </Field>
        <SettingsRow label={_('Format')}>
          <SettingsSelect
            value={
              isMiMo
                ? draft.responseFormat === 'wav'
                  ? 'wav'
                  : 'mp3'
                : (draft.responseFormat ?? 'mp3')
            }
            onChange={(e) =>
              update({ responseFormat: e.target.value as CustomTTSService['responseFormat'] })
            }
            ariaLabel={_('Format')}
            options={
              isMiMo
                ? [
                    { value: 'mp3', label: 'MP3' },
                    { value: 'wav', label: 'WAV' },
                  ]
                : [
                    { value: 'mp3', label: 'MP3' },
                    { value: 'wav', label: 'WAV' },
                    { value: 'none', label: _('Default') },
                  ]
            }
          />
        </SettingsRow>
        <SettingsSwitchRow
          label={_('Enabled')}
          checked={!draft.disabled}
          onChange={() => update({ disabled: !draft.disabled || undefined })}
        />
      </BoxedList>

      <div className='flex flex-col gap-3 px-4'>
        {error && <p className='text-error whitespace-pre-line break-words text-sm'>{error}</p>}
        {voiceCount !== null && (
          <p className='text-base-content/70 text-sm'>
            {_('{{count}} voices available', { count: voiceCount })}
          </p>
        )}
        <div className='flex justify-end gap-2'>
          <button
            type='button'
            className='btn btn-ghost btn-sm eink-bordered'
            onClick={handleTest}
            disabled={!canSave || testing}
          >
            {testing ? <PiSpinner className='size-4 animate-spin' /> : _('Test')}
          </button>
          <button
            type='button'
            className='btn btn-contrast btn-sm'
            onClick={handleSave}
            disabled={!canSave}
          >
            {_('Save')}
          </button>
        </div>
      </div>

      {service && (
        <BoxedList>
          <button
            type='button'
            className='text-error w-full py-3 text-start'
            onClick={handleDelete}
          >
            {_('Delete TTS Service')}
          </button>
        </BoxedList>
      )}
    </div>
  );
};

export default CustomTTSServiceEditor;
