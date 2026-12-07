interface DesignToggleProps { modern: boolean; onToggle: () => void }
export function DesignToggle({ modern, onToggle }: DesignToggleProps) {
  return <button type="button" className="design-toggle" onClick={onToggle} title="Переключить оформление приложения" aria-label={modern ? 'Перейти на классический интерфейс приложения' : 'Перейти на новый интерфейс приложения'}> {modern ? 'Классический вид' : 'Новый вид'} <span aria-hidden="true">↗</span></button>;
}
