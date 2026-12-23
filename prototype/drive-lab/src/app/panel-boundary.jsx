import { Component, lazy } from "react";

/**
 * A panel whose code arrives on demand. React.lazy remembers a failed download
 * for ever, so `forget()` lets the next opening ask the network again.
 */
export function onDemand(load) {
  let current = null;
  const Panel = (props) => {
    const Loaded = current ??= lazy(load);
    return <Loaded {...props} />;
  };
  Panel.forget = () => { current = null; };
  return Panel;
}

/**
 * Keeps a panel's failure inside the panel. Without it one download lost in a
 * tunnel, or one exception while a panel draws, unmounts the whole instrument.
 */
export class PanelBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.panel?.forget?.();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { label, titleId, onClose } = this.props;
    return (
      <header className="stats-heading" role="status">
        <div><small>{label}</small><h2 id={titleId}>Not loaded · the drive goes on</h2></div>
        <nav aria-label={`${label} recovery`}>
          <button onClick={() => this.setState({ failed: false })}>Try again</button>
          {onClose ? <button data-dialog-initial-focus onClick={onClose}>Close</button> : null}
        </nav>
      </header>
    );
  }
}

/** The last net: a page that can still be read and restarted instead of an empty one. */
export class InstrumentBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="field-failure" role="alert">
        <strong>SEDICIVALVOLE</strong>
        <span>The instrument stopped · reload to start again</span>
        <button onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
