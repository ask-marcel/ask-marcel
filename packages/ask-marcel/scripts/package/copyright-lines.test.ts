import { describe, expect, it } from 'bun:test';
import { holderIn, missingHolders } from './copyright-lines.ts';

const LINES: ReadonlyArray<readonly [string, string | undefined]> = [
  ['// Copyright (c) 2014 Ada Writer <ada@example.com>', 'ada writer'],
  [' * (C) 2010-2012 Ada Writer', 'ada writer'],
  ['/*! tool.js © 2011 Ada Writer */ const a = 1;', 'ada writer'],
  ['# Copyright Ada Writer. All rights reserved.', 'ada writer'],
  ['Copyright 2011 Ada Writer', 'ada writer'],
  ['// (c) Ada Writer', 'ada writer'],
  [' * © Ada Writer', 'ada writer'],
  [' * @copyright Ada Writer', 'ada writer'],
  ['// COPYRIGHT 2020 Ada Writer', 'ada writer'],
  ['// copyright 2020 ada writer', 'ada writer'],
  ['// Copyright by Ada Writer', 'ada writer'],
  ['// Copyright: Ada Writer', 'ada writer'],
  ['// Portions Copyright Ada Writer', 'ada writer'],
  ['// Copyright  2020  Ada Writer', 'ada writer'],
  [' - Copyright (c) Ada Writer (example.com)', 'ada writer'],
  ['x(); // Copyright Ada Writer', 'ada writer'],
  ['// Copyright 2020-present, Ada Writer', 'ada writer'],
  ['// (c) 2020 Ada Writer | MIT', 'ada writer'],
  ['// (c) 2020 Ada Writer, MIT License', 'ada writer'],
  ['// Copyright 2020, 2021 by Ada Writer', 'ada writer'],
  ['// (C) 2013-present Ada Writer -- https://example.com', 'ada writer'],
  ['// Copyright Ada Writer 2020 - present', 'ada writer'],
  ['/* Copyright (c) 2020 Ada Writer */ export const b = 2;', 'ada writer'],
  ['// Copyright 2020 Ada Writer; see LICENSE', 'ada writer'],
  ['// Copyright 2020 Ada Writer. Released under a license', 'ada writer'],
  ['// Copyright 2011 W3C', 'w3c'],
  ['// Copyright Ada Writer 2020', 'ada writer'],
  ['// Copyright Ada Writer 2020  present', 'ada writer'],
  ['// Copyright 2020 Ada Writer, All Rights Reserved.\r', 'ada writer'],
  [' * Portions  Copyright Ada Writer', 'ada writer'],
  ['// (c) 2020 Ada Writer -- the tool', 'ada writer'],
  ['// (c) 2020 Ada Writer |MITx', 'ada writer mitx'],
  ['// (c) 2020 Ada Writer | the tool', 'ada writer'],
  ['// (c) 2020 Ada Writer - the tool', 'ada writer'],
  ['// (c) 2020 Ada-Marie Writer', 'ada marie writer'],
  ['// Copyright 2020 https://example.com/ada Ada Writer', 'ada writer'],
  ['// Copyright Ada Writer 2020–present', 'ada writer'],
  ['// Copyright Big Notice Works', 'big notice works'],
  ['// the copyright of Ada', undefined],
  ['// Copyright Holder', undefined],
  ['// Copyright Owner', undefined],
  ['// Copyright Notices', undefined],
  ['// Copyright License', undefined],
  ['// Copyright Licences', undefined],
  ['// Copyright (c) 2020', undefined],
  ['// Copyright (c) 2020. All rights reserved.', undefined],
  ['list.map((c) => c.id);', undefined],
  ['(c) => c.id', undefined],
  ['c: ["©", "x"],', undefined],
  ['const text = "Copyright Ada Writer";', undefined],
  ['// The above copyright notice and this permission notice', undefined],
  ['// copyright notice, this list of conditions', undefined],
  ['// COPYRIGHT HOLDERS AND CONTRIBUTORS', undefined],
  ['// Copyright Notice', undefined],
  ['const year = 2020;', undefined],
];

describe('the holder of a copyright line', () => {
  it.each(LINES)('in "%s" is %s', (line, holder) => {
    expect(holderIn(line)).toBe(holder);
  });
});

describe('the holders that no license text names', () => {
  const code = '// Copyright 2014 Ada Writer\n// Copyright 2015 Bo Coder\n// (c) 2016 Ada Writer\n';

  it('are named one time each', () => {
    expect(missingHolders(code, '')).toEqual(['ada writer', 'bo coder']);
  });

  it('are not the ones that a text names, with other years or on two lines', () => {
    expect(missingHolders(code, 'Copyright (c) 2001\nBo\n  Coder')).toEqual(['ada writer']);
  });

  it('are compared by whole words', () => {
    expect(missingHolders('// (c) 2011 W3C', 'the law3cases')).toEqual(['w3c']);
  });
});
