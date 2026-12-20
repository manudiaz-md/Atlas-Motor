'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const valid=require('../escritorio/obd.cjs');
const {obd:{puerto,hardware}}=require('../escritorio/config.cjs');
const otro=puerto==='COM2'?'COM3':'COM2';
const textosValidos=[
 '[OBD]\nPort='+puerto+'\nHardware='+hardware,
 '; nota\n\n [ obd ] \r\n Hardware = '+hardware+' ; C\nRetry=ON\n Port = '+puerto.toLowerCase()+' # abc\n[OBD2]\nPort='+otro,
 'hardware='+hardware.toLowerCase()+'\nport='+puerto.toLowerCase()
];
for(const [i,s] of textosValidos.entries())test('OBD válido '+i,()=>assert.ok(valid(s)));
const textosInvalidos=[
 '[OBD]\nPort='+otro+'\nHardware='+hardware,
 '[OBD]\nPort='+puerto+'\n[OBD2]\nHardware='+hardware,
 '[OBD2]\nPort='+puerto+'\nHardware='+hardware,
 'Port='+puerto+'\nPort='+otro+'\nHardware='+hardware,
 '[OBD]\n;Port='+puerto+'\nHardware='+hardware,
 'Port='+puerto+'\nHardware=OBD'
];
for(const [i,s] of textosInvalidos.entries())test('OBD rechazado '+i,()=>assert.ok(!valid(s)));
