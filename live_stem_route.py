"""Set and restore Windows default playback roles for a live mix."""
import ctypes as ct
from uuid import UUID


def get_default(role):
    from soundcard.mediafoundation import _DeviceEnumerator, _com, _ffi
    with _DeviceEnumerator() as enumerator:
        device = _ffi.new("IMMDevice **")
        pointer = enumerator._ptr[0]
        result = pointer.lpVtbl.GetDefaultAudioEndpoint(pointer, 0, role, device)
        _com.check_error(result)
        try:
            return enumerator._device_id(device)
        finally:
            _com.release(device)


def set_default(endpoint, role):
    # Windows' audio policy COM interface used for default-device selection.
    class_id = (ct.c_byte * 16).from_buffer_copy(UUID("870af99c-171d-4f9e-af0d-e63df40c2bc9").bytes_le)
    interface_id = (ct.c_byte * 16).from_buffer_copy(UUID("f8679f50-850a-41cf-9c72-430f290290c8").bytes_le)
    policy = ct.c_void_p()
    create = ct.OleDLL("ole32").CoCreateInstance
    create.argtypes = [ct.c_void_p, ct.c_void_p, ct.c_ulong, ct.c_void_p, ct.POINTER(ct.c_void_p)]
    create(class_id, None, 1, interface_id, ct.byref(policy))
    table = ct.cast(policy, ct.POINTER(ct.POINTER(ct.c_void_p))).contents
    release = ct.WINFUNCTYPE(ct.c_ulong, ct.c_void_p)(table[2])
    set_endpoint = ct.WINFUNCTYPE(ct.HRESULT, ct.c_void_p, ct.c_wchar_p, ct.c_int)(table[13])
    try:
        set_endpoint(policy, endpoint, role)
        if get_default(role) != endpoint:
            raise RuntimeError("Windows did not switch to the selected capture device.")
    finally:
        release(policy)


class PlaybackRoute:
    def __init__(self, endpoint, fallback):
        self.endpoint = endpoint
        self.fallback = fallback
        self.previous = {}

    def activate(self):
        for role in (0, 1):
            original = get_default(role)
            self.previous[role] = self.fallback if original == self.endpoint else original
            if original != self.endpoint:
                set_default(self.endpoint, role)

    def restore(self):
        errors = []
        for role, original in self.previous.items():
            try:
                if get_default(role) == self.endpoint:
                    set_default(original, role)
            except Exception as error:
                errors.append(str(error))
        if errors:
            raise RuntimeError("Could not restore Windows playback. " + " ".join(errors))
