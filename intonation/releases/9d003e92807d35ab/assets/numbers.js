(() => { const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  function nearestAllowed(value, values) {
    return values.reduce(
      (best, candidate) => Math.abs(candidate - value) < Math.abs(best - value) ? candidate : best,
      values[0],
    );
  }
  function createDragNumber(button, options) {
    const valueLabel = document.createElement("span");
    valueLabel.className = "drag-number-value";
    button.replaceChildren(valueLabel);
    const values = options.values;
    const initialValue = Number(button.dataset.value);
    const defaultValue = () => typeof options.defaultValue === "function" ? options.defaultValue() : options.defaultValue;
    let value = nearestAllowed(Number.isFinite(initialValue) ? initialValue : defaultValue(), values);
    let pointerId = null;
    let startY = 0;
    let startIndex = 0;
    let dragValues = values;
    let startValue = value;
    let startX = 0;
    let moved = false;
    let pointerType = "mouse";
    let holdTimer = 0;
    let held = false;
    let suppressTouchContextUntil = 0;
    let wheelRemainder = 0;
    let lastWheelAt = -Infinity;

    const clearHold = () => {
      if (holdTimer) window.clearTimeout(holdTimer);
      holdTimer = 0;
    };
    const cancelPointer = () => {
      clearHold();
      const captured = pointerId;
      pointerId = null;
      if (captured !== null && button.hasPointerCapture(captured)) button.releasePointerCapture(captured);
    };

    function interactionValues() {
      const configured = typeof options.stepValues === "function" ? options.stepValues() : values;
      if (configured.includes(value)) return configured;
      return [...configured, value].sort((left, right) => left - right);
    }

    function update(next, emit = true) {
      const nextValue = nearestAllowed(Number(next), values);
      const changed = nextValue !== value;
      value = nextValue;
      button.dataset.value = String(value);
      valueLabel.textContent = options.format(value);
      button.setAttribute("aria-valuenow", String(value));
      button.setAttribute("aria-valuemin", String(values[0]));
      button.setAttribute("aria-valuemax", String(values.at(-1)));
      button.setAttribute("aria-valuetext", options.aria(value));
      if (changed && emit) button.dispatchEvent(new Event("input", { bubbles: true }));
      return value;
    }

    function advanceClick() {
      const stops = interactionValues();
      const step = typeof options.clickStep === "function" ? options.clickStep(value) : options.clickStep;
      const next = Number.isFinite(step) && step > 0 ? value + step
        : stops[Math.min(stops.length - 1, stops.indexOf(value) + 1)];
      update(options.wrapOnClick && value === values.at(-1) ? values[0] : next);
    }

    button.setAttribute("role", "spinbutton");
    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      cancelPointer();
      pointerId = event.pointerId;
      pointerType = event.pointerType || "mouse";
      startX = event.clientX;
      startY = event.clientY;
      startValue = value;
      held = false;
      moved = false;
      dragValues = interactionValues();
      startIndex = dragValues.indexOf(value);
      button.setPointerCapture(pointerId);
      if (options.onHold) holdTimer = window.setTimeout(() => {
        holdTimer = 0;
        held = true;
        suppressTouchContextUntil = performance.now() + 800;
        options.onHold();
      }, 600);
      event.preventDefault();
    });
    button.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointerId || !button.hasPointerCapture(pointerId) || held) return;
      const delta = startY - event.clientY;
      const indexDelta = Math.round(delta / (options.pixelsPerStep || 8));
      if (indexDelta !== 0 || Math.hypot(event.clientX - startX, delta) > 4) moved = true;
      if (indexDelta !== 0 || Math.hypot(event.clientX - startX, delta) > 8) clearHold();
      // Horizontal displacement is deliberately ignored so a finger can move
      // aside to reveal the value without editing it. Zero vertical
      // displacement remains anchored to the original index, letting a drag
      // move away and return without skipping the starting value.
      update(dragValues[clamp(startIndex + indexDelta, 0, dragValues.length - 1)]);
    });
    const endPointer = (event) => {
      if (event.pointerId !== pointerId) return;
      cancelPointer();
      if (!held && !moved && event.type === "pointerup") advanceClick();
      if (!held && event.type === "pointerup" && startValue !== value) options.onManualChange?.(startValue, value, event.pointerType);
    };
    button.addEventListener("pointerup", endPointer);
    button.addEventListener("pointercancel", endPointer);
    button.addEventListener("lostpointercapture", cancelPointer);
    button.addEventListener("contextmenu", (event) => {
      if (options.onHold && (event.pointerType || pointerType) !== "mouse"
        && (pointerId !== null || performance.now() < suppressTouchContextUntil)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      cancelPointer();
    });
    button.addEventListener("dblclick", () => { if (options.resetOnDoubleClick !== false) update(defaultValue()); });
    button.addEventListener("click", event => {
      if (event.detail !== 0 || event.pointerType) return;
      const before = value;
      advanceClick();
      if (before !== value) options.onManualChange?.(before, value, "keyboard");
    });
    button.addEventListener("wheel", event => {
      if (button.disabled || pointerId !== null || event.ctrlKey || event.metaKey
        || !Number.isFinite(event.deltaY) || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      event.stopPropagation();
      const unit = options.wheelPixelsPerStep || 24;
      const delta = -event.deltaY * (event.deltaMode === 1 ? unit : event.deltaMode === 2 ? unit * 10 : 1);
      if (event.timeStamp - lastWheelAt > 200 || Math.sign(delta) !== Math.sign(wheelRemainder)) wheelRemainder = 0;
      lastWheelAt = event.timeStamp;
      wheelRemainder += delta;
      const steps = Math.trunc(wheelRemainder / unit);
      if (!steps) return;
      wheelRemainder -= steps * unit;
      const stops = interactionValues(), before = value;
      const index = clamp(stops.indexOf(value) + steps, 0, stops.length - 1);
      update(stops[index]);
      // No accumulated scroll debt at a limit: reversing changes the value immediately.
      if (index === 0 || index === stops.length - 1) wheelRemainder = 0;
      if (before !== value) options.onManualChange?.(before, value, "wheel");
    }, {passive: false});
    button.addEventListener("keydown", (event) => {
      if (options.onHold && event.shiftKey && event.key === "Enter") {
        cancelPointer();
        event.preventDefault();
        if (!event.repeat) options.onHold();
        return;
      }
      if (event.key === "Escape" || event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) cancelPointer();
      const before = value;
      const stepValues = interactionValues();
      const index = stepValues.indexOf(value);
      if (["ArrowUp", "ArrowRight"].includes(event.key)) update(stepValues[Math.min(stepValues.length - 1, index + 1)]);
      else if (["ArrowDown", "ArrowLeft"].includes(event.key)) update(stepValues[Math.max(0, index - 1)]);
      else if (event.key === "Home") update(stepValues[0]);
      else if (event.key === "End") update(stepValues.at(-1));
      else if (event.key === "0") update(defaultValue());
      else return;
      event.preventDefault();
      if (event.key !== "0" && before !== value) options.onManualChange?.(before, value, "keyboard");
    });
    update(value, false);
    return { value: () => value, setValue: update };
  }

window.MeleteDragNumber=createDragNumber; })();
