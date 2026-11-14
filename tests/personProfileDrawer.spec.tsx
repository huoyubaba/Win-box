// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PersonProfileDrawer } from '../src/renderer/components/PersonProfileDrawer';
import { client } from '../src/renderer/api/client';
import type { PersonProfile } from '../src/shared/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PersonProfileDrawer', () => {
  it('renders nothing when person is null', () => {
    const { container } = render(
      <PersonProfileDrawer person={null} onClose={vi.fn()} onSelectWork={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('loads and displays actor profile details and filmography', async () => {
    const mockProfile: PersonProfile = {
      id: 12345,
      name: '张若昀',
      originalName: 'Ruoyun Zhang',
      gender: '男',
      birthday: '1988-08-24',
      placeOfBirth: '中国, 北京',
      knownForDepartment: 'Acting',
      biography: '中国内地男演员，毕业于北京电影学院。',
      credits: [
        {
          id: 101,
          title: '庆余年',
          mediaType: 'tv',
          year: 2019,
          character: '范闲',
          voteAverage: 8.5,
        },
      ],
      source: 'tmdb',
    };

    vi.spyOn(client, 'metaPersonDetail').mockResolvedValue(mockProfile);

    const onClose = vi.fn();
    const onSelectWork = vi.fn();

    render(
      <PersonProfileDrawer
        person={{ idOrName: 12345, displayName: '张若昀' }}
        onClose={onClose}
        onSelectWork={onSelectWork}
        loadProfile={vi.fn().mockResolvedValue(mockProfile)}
      />,
    );

    // Initial loading or wait for data
    await waitFor(() => {
      expect(screen.getByText('Ruoyun Zhang')).toBeDefined();
    });

    expect(screen.getByText('中国内地男演员，毕业于北京电影学院。')).toBeDefined();
    expect(screen.getByText('生于 1988-08-24')).toBeDefined();
    expect(screen.getByText('庆余年')).toBeDefined();
    expect(screen.getByText('饰 范闲')).toBeDefined();

    // Click on work card to trigger 1-click play/search
    fireEvent.click(screen.getByRole('button', { name: '搜索并播放 庆余年' }));
    expect(onSelectWork).toHaveBeenCalledWith('庆余年');

    // Click on close button
    fireEvent.click(screen.getByRole('button', { name: '关闭影人面板' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
