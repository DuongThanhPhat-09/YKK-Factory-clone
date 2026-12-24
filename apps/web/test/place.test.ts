// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followPlace, goTo, placeOf } from '../src/store/place';
import { useTour } from '../src/store/tour';
import { useUi } from '../src/store/ui';

const pristine = useUi.getState();
const ui = () => useUi.getState();
let end = () => {};
beforeEach(() => {
  history.replaceState(null, '', '/');
  useUi.setState(pristine, true);
  useTour.getState().end();
});
afterEach(() => {
  end();
  end = () => {};
  vi.restoreAllMocks();
});
const back = async () => {
  const seen = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
  history.back();
  await seen;
};

describe('the address of a place', () => {
  it('leads to every kind of place and back to its address', () => {
    for (const place of [
      '',
      'F2',
      'F2-2',
      'WVG',
      'WVG-03',
      'WH1',
      'processes',
      'warehouse',
      'today',
      'settings',
    ]) {
      goTo(place);
      expect(placeOf(ui())).toBe(place);
    }
  });
  it('does not mind small letters, and takes what is no place for the whole site', () => {
    goTo('wvg-03');
    expect(ui().machineId).toBe('WVG-03');
    goTo('nowhere');
    expect(placeOf(ui())).toBe('');
  });
});

describe('the address bar', () => {
  it('opens the page where the address says', () => {
    history.replaceState(null, '', '/#DYE-02');
    end = followPlace();
    expect(ui()).toMatchObject({ machineId: 'DYE-02', floorId: 'F2-1', entered: 'F2' });
    expect(location.hash).toBe('#DYE-02');
  });
  it('is put right when it names no place', () => {
    history.replaceState(null, '', '/#%E0%A4%A');
    end = followPlace();
    expect(location.hash).toBe('');
  });
  it('follows what is chosen, and the back button returns', async () => {
    end = followPlace();
    ui().enter('F3');
    expect(location.hash).toBe('#F3-1');
    ui().selectMachine('PCK-01');
    expect(location.hash).toBe('#PCK-01');
    await back();
    expect(ui()).toMatchObject({ floorId: 'F3-1', machineId: null });
    await back();
    expect(ui().entered).toBeNull();
    expect(location.hash).toBe('');
  });
  it('adds nothing for what is not a change of place', () => {
    end = followPlace();
    const push = vi.spyOn(history, 'pushState');
    ui().toggle('showLabels');
    ui().resetView();
    expect(push).not.toHaveBeenCalled();
  });
  it('stays as it is during the tour, and says where it ended', () => {
    end = followPlace();
    const push = vi.spyOn(history, 'pushState');
    useTour.getState().start();
    ui().showFloor('F1-1');
    ui().showFloor('F2-2');
    expect(location.hash).toBe('');
    useTour.getState().end();
    expect(location.hash).toBe('#F2-2');
    expect(push).not.toHaveBeenCalled();
  });
});
