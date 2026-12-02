import React, { useEffect, useState } from 'react';
import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { ensureCustomTTSServicesLoaded, useCustomTTSStore } from '@/store/customTTSStore';
import { MIMO_TTS_MODEL } from '@/services/tts/providers/openaiCompatible';
import { BoxedList, NavigationRow } from './primitives';
import { AddButton } from './CustomTranslators';
import SubPageHeader from './SubPageHeader';
import CustomTTSServiceEditor from './CustomTTSServiceEditor';

// undefined: the list; null: a new service; 'mimo': prefilled Xiaomi MiMo; a string: that service.
type Editing = string | null | undefined;

const CustomTTSServices: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const _ = useTranslation();
  const { envConfig } = useEnv();
  const [editing, setEditing] = useState<Editing>(undefined);
  const services = useCustomTTSStore((s) => s.services).filter((s) => !s.deletedAt);
  const backToList = () => setEditing(undefined);

  useEffect(() => {
    ensureCustomTTSServicesLoaded(envConfig);
  }, [envConfig]);

  if (editing !== undefined) {
    const initialDraft =
      editing === 'mimo'
        ? {
            name: 'Xiaomi MiMo',
            baseUrl: 'https://api.xiaomimimo.com/v1',
            model: MIMO_TTS_MODEL,
            responseFormat: 'mp3' as const,
            voices: '',
          }
        : undefined;
    return (
      <CustomTTSServiceEditor
        key={editing ?? 'new'}
        service={editing === 'mimo' ? undefined : services.find((s) => s.id === editing)}
        initialDraft={initialDraft}
        onBack={backToList}
      />
    );
  }

  return (
    <div className='my-4 w-full space-y-6'>
      <SubPageHeader
        parentLabel={_('TTS')}
        currentLabel={_('Custom TTS Services')}
        description={_(
          'Read aloud with your own speech service, such as Xiaomi MiMo, OpenAI, or a self-hosted Kokoro server. Its voices appear in the voice list for every book.',
        )}
        onBack={onBack}
      />
      <div className='space-y-2'>
        {services.length > 0 && (
          <BoxedList cardClassName='overflow-hidden'>
            {services.map((s) => (
              <NavigationRow
                key={s.id}
                title={s.name}
                status={[s.model, s.disabled ? _('Disabled') : ''].filter(Boolean).join(' · ')}
                onClick={() => setEditing(s.id)}
              />
            ))}
          </BoxedList>
        )}
        <div className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
          <AddButton label={_('Add TTS Service')} onClick={() => setEditing(null)} />
          <AddButton label={_('Add Xiaomi MiMo TTS')} onClick={() => setEditing('mimo')} />
        </div>
      </div>
    </div>
  );
};

export default CustomTTSServices;
