import { createContext, useCallback, useContext, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { Modal } from './ui.jsx';

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolveRef = useRef(null);

  const confirm = useCallback((options) => {
    const config = typeof options === 'string' ? { message: options } : options;
    return new Promise((resolve) => {
      if (resolveRef.current) resolveRef.current(false);
      resolveRef.current = resolve;
      setDialog({
        title: config.title || 'Подтверждение',
        message: config.message || '',
        detail: config.detail || '',
        confirmLabel: config.confirmLabel || 'Подтвердить',
        cancelLabel: config.cancelLabel || 'Отмена',
        tone: config.tone || 'danger',
      });
    });
  }, []);

  function finish(answer) {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    setDialog(null);
    if (resolve) resolve(answer);
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <Modal
          title={dialog.title}
          className="modal-confirm"
          onClose={() => finish(false)}
          footer={(
            <div className="confirm-actions">
              <button type="button" className="button ghost" onClick={() => finish(false)} autoFocus>
                {dialog.cancelLabel}
              </button>
              <button
                type="button"
                className={`button ${dialog.tone === 'primary' ? 'primary' : 'danger'}`}
                onClick={() => finish(true)}
              >
                <Icon name={dialog.tone === 'primary' ? 'check' : 'alert'} size={16} />
                {dialog.confirmLabel}
              </button>
            </div>
          )}
        >
          <div className={`confirm-dialog confirm-${dialog.tone}`}>
            <div className="confirm-icon">
              <Icon name={dialog.tone === 'primary' ? 'info' : 'alert'} size={23} strokeWidth={2} />
            </div>
            <div className="confirm-text">
              <p className="confirm-message">{dialog.message}</p>
              {dialog.detail && <p className="confirm-detail">{dialog.detail}</p>}
            </div>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm должен использоваться внутри ConfirmProvider');
  return confirm;
}
