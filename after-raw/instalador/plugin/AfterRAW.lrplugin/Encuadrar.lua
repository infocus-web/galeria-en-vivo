-- Extras de plugin > Encuadrar automáticamente (ver Encuadre.lua)
local LrFunctionContext = import 'LrFunctionContext'
local Encuadre = require 'Encuadre'
LrFunctionContext.postAsyncTaskWithContext('Encuadrar automáticamente', Encuadre.encuadrar)
