import { useEffect, useRef, useState, type ReactNode } from 'react';
import { observeAvailability, type Availability } from './externalLive';

export function ExternalLive({origin, children}: {origin: string; children: ReactNode}) {
  const [availability, setAvailability] = useState<Availability>('unavailable');
  const submitted = useRef(false);
  useEffect(() => {
    const reset = () => { submitted.current = false; };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  useEffect(() => {
    setAvailability('unavailable');
    return observeAvailability(origin, setAvailability);
  }, [origin]);
  const available = availability === 'available';
  return <div className="external-live">
    {available && <p className="choose-mode">Выберите режим</p>}
    <div className="buttons">
      {available && <form method="post" target="_self" action={`${origin}/enter`} onSubmit={event => {
        if (submitted.current) { event.preventDefault(); return; }
        event.currentTarget.querySelector('input')!.value = crypto.randomUUID();
        submitted.current = true;
      }}>
        <input type="hidden" name="intent"/>
        <button type="submit" className="action">Живой режим</button>
      </form>}
      {children}
    </div>
    <p className="subtle" role="status">{available
      ? 'Откроется симулятор без вызова LLM. Выберите запрос после подготовки.'
      : availability === 'busy' ? 'Живой режим занят. Вы можете посмотреть сохранённый пример.'
      : 'Живой режим сейчас недоступен. Вы можете посмотреть сохранённый пример.'}</p>
  </div>;
}
