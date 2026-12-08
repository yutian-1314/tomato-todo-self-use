import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InstallDialog from './InstallDialog';

function mockApk(ok: boolean): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok }) as Response)
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('InstallDialog', () => {
  it('有 APK 时显示下载按钮', async () => {
    mockApk(true);
    render(<InstallDialog />);

    expect(await screen.findByRole('link', { name: '下载 Android 版（APK）' })).toBeTruthy();
  });

  it('没有 APK 时给安装到主屏幕的指引', async () => {
    mockApk(false);
    render(<InstallDialog />);

    expect(await screen.findByText(/添加到主屏幕/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /APK/ })).toBeNull();
  });

  it('关掉后下次打开还会弹', async () => {
    mockApk(true);
    const { unmount } = render(<InstallDialog />);
    fireEvent.click(await screen.findByRole('button', { name: '这次先不用' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    unmount();

    render(<InstallDialog />);

    expect(await screen.findByRole('dialog')).toBeTruthy();
  });
});
