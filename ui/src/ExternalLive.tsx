import { useEffect, useState, type ReactNode } from 'react';
import { observeAvailability, type Availability } from './externalLive';

export function ExternalLive({origin, children}: {origin: string; children: ReactNode}) {
  const [availability, setAvailability] = useState<Availability>('unavailable');
  useEffect(() => {
    setAvailability('unavailable');
    return observeAvailability(origin, setAvailability);
  }, [origin]);
  const available = availability === 'available';
  return <div className="external-live">
    {available && <p className="choose-mode">Выберите режим</p>}
    <div className="buttons">
      {available && <a className="action" href={`${origin}/#live`} target="_blank" rel="noopener noreferrer">Живой режим</a>}
      {children}
    </div>
    <p className="subtle" role="status">{available
      ? 'Симулятор без вызова LLM откроется в отдельной вкладке.'
      : availability === 'busy' ? 'Живой режим занят. Вы можете посмотреть сохранённый пример.'
      : 'Живой режим сейчас недоступен. Вы можете посмотреть сохранённый пример.'}</p>
  </div>;
}
