#include "Zip.h"
#include <zlib.h>
#include <algorithm>

namespace kettu {
Bytes deflate(View body) {
  z_stream stream{};
  if (deflateInit2(&stream, 6, Z_DEFLATED, -15, 8, Z_DEFAULT_STRATEGY) != Z_OK) throw std::runtime_error("zlib did not start");
  Bytes out(deflateBound(&stream, body.size) + 16);
  stream.next_in = body.data;
  stream.avail_in = body.size;
  stream.next_out = out.data();
  stream.avail_out = out.size();
  int code = ::deflate(&stream, Z_FINISH);
  out.resize(stream.total_out);
  deflateEnd(&stream);
  if (code != Z_STREAM_END) throw std::runtime_error("zlib could not pack the message");
  return out;
}

std::optional<Bytes> inflate(View body, size_t limit) {
  z_stream stream{};
  if (inflateInit2(&stream, -15) != Z_OK) throw std::runtime_error("zlib did not start");
  std::unique_ptr<z_stream, int (*)(z_stream*)> ends(&stream, inflateEnd);
  Bytes out, chunk(64 * 1024);
  out.reserve(std::min(limit, body.size * 5));
  stream.next_in = body.data;
  stream.avail_in = body.size;
  while (true) {
    stream.next_out = chunk.data();
    stream.avail_out = chunk.size();
    int code = ::inflate(&stream, Z_NO_FLUSH);
    if (code != Z_OK && code != Z_STREAM_END) throw std::runtime_error("zlib could not read the message");
    out.insert(out.end(), chunk.begin(), chunk.end() - stream.avail_out);
    if (out.size() > limit) return std::nullopt;
    if (code == Z_STREAM_END) return out;
    if (!stream.avail_in && stream.avail_out) throw std::runtime_error("The message ends early");
  }
}
} // namespace kettu
