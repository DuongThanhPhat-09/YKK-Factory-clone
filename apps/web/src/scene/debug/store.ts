import { create } from 'zustand';

/** Development only, with ?debug in the address. The production build contains none of it. */
export const DEBUG = import.meta.env.DEV && new URLSearchParams(location.search).has('debug');
