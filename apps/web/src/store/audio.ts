import { create } from 'zustand';

interface AudioStore {
  /** Always off at first: sound is only made when somebody asks for it. */
  on: boolean;
}
