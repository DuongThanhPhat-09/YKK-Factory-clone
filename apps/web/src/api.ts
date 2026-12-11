import { useCallback, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message);
  }
}
