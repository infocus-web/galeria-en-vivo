-- Extras de plugin > Blanco y negro para repetidas (ver Encuadre.lua)
local LrFunctionContext = import 'LrFunctionContext'
local Encuadre = require 'Encuadre'
LrFunctionContext.postAsyncTaskWithContext('Blanco y negro para repetidas', Encuadre.blancoYNegro)
