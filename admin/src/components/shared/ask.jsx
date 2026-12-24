import { useEffect, useState } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

let show = null;

/**
 * `await askConfirm('Supprimer ce module ?', { confirm: 'Supprimer', danger: true })` -> true or false.
 * In place of window.confirm; AskHost (in the layout) draws it.
 */
export const askConfirm = (title, options = {}) => new Promise((resolve) => (show ? show({ title, ...options, resolve }) : resolve(window.confirm(title))));

/** `await askText('Nouvelle date', { type: 'date' })` -> the text, or null. In place of window.prompt. */
export const askText = (title, options = {}) => new Promise((resolve) => (show ? show({ title, input: true, ...options, resolve }) : resolve(window.prompt(title))));

export function AskHost() {
  const [ask, setAsk] = useState(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    show = (next) => {
      setValue('');
      setAsk(next);
    };
    return () => {
      show = null;
    };
  }, []);

  const close = (yes) => {
    ask?.resolve(ask.input ? (yes ? value.trim() : null) : yes);
    setAsk(null);
  };

  return (
    <Dialog open={!!ask} onOpenChange={(open) => !open && close(false)}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => { e.preventDefault(); close(true); }} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{ask?.title}</DialogTitle>
            <DialogDescription className={ask?.text ? '' : 'sr-only'}>{ask?.text || 'Confirmation'}</DialogDescription>
          </DialogHeader>
          {ask?.input && <Input autoFocus aria-label={ask.title} type={ask.type || 'text'} min={ask.min} placeholder={ask.placeholder} value={value} onChange={(e) => setValue(e.target.value)} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>Annuler</Button>
            <Button type="submit" variant={ask?.danger ? 'destructive' : 'default'} disabled={!!ask?.input && !value.trim()}>{ask?.confirm || 'Confirmer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
